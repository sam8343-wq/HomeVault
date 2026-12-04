import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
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

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export default function HouseholdsScreen() {
  const {
    session,
    authLoading,
    households,
    currentHousehold,
    householdsLoading,
    householdError,
    refreshHouseholds,
    selectHousehold,
  } = useAuth();
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!authLoading && !session) return <Redirect href="/sign-in" />;

  const openHousehold = (householdId: string) => {
    selectHousehold(householdId);
    router.replace('/(tabs)');
  };

  const createHousehold = async () => {
    const householdName = name.trim();
    if (!householdName) {
      setError('Enter a name for your household.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error: createError } = await supabase.rpc('create_household', {
      p_name: householdName,
    });
    if (createError) {
      setError(createError.message);
      setBusy(false);
      return;
    }
    await refreshHouseholds(data as string);
    setBusy(false);
    router.replace('/(tabs)');
  };

  const joinHousehold = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setError('Enter the invite code shared by a household member.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error: joinError } = await supabase.rpc('join_household', {
      p_join_code: code,
    });
    if (joinError) {
      setError(joinError.message);
      setBusy(false);
      return;
    }
    await refreshHouseholds(data as string);
    setBusy(false);
    router.replace('/(tabs)');
  };

  const signOut = async () => {
    setBusy(true);
    const { error: signOutError } = await supabase.auth.signOut();
    setBusy(false);
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    router.replace('/sign-in');
  };

  if (authLoading || householdsLoading) {
    return (
      <View style={[styles.loading, { backgroundColor: c.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const inputStyle = [
    styles.input,
    { color: c.text, borderColor: c.border, backgroundColor: c.field },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.content}>
            <Text style={[styles.title, { color: c.text }]}>Your households</Text>
            <Text style={[styles.subtitle, { color: c.muted }]}>
              Create a shared space or join one with an invite code.
            </Text>

            {households.map((household) => {
              const active = household.id === currentHousehold?.id;
              return (
                <View
                  key={household.id}
                  style={[styles.householdCard, { backgroundColor: c.field, borderColor: c.border }]}
                >
                  <View style={styles.householdInfo}>
                    <Text style={[styles.householdName, { color: c.text }]}>
                      {household.name}
                    </Text>
                    <Text selectable style={[styles.inviteCode, { color: c.muted }]}>
                      Invite code: {household.join_code}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => openHousehold(household.id)}
                    style={[styles.smallButton, { backgroundColor: active ? c.field : c.accent, borderColor: c.accent }]}
                  >
                    <Text style={{ color: active ? c.accent : c.onAccent, fontWeight: '700' }}>
                      {active ? 'Open' : 'Switch'}
                    </Text>
                  </Pressable>
                </View>
              );
            })}

            <View style={[styles.panel, { backgroundColor: c.panel }]}>
              <Text style={[styles.panelTitle, { color: c.text }]}>Create a household</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Household name"
                placeholderTextColor={c.muted}
                maxLength={120}
                returnKeyType="done"
                onSubmitEditing={createHousehold}
                style={inputStyle}
              />
              <Pressable
                onPress={createHousehold}
                disabled={busy || !name.trim()}
                style={[styles.primaryButton, { backgroundColor: c.accent, opacity: busy || !name.trim() ? 0.55 : 1 }]}
              >
                <Text style={[styles.buttonText, { color: c.onAccent }]}>Create household</Text>
              </Pressable>
            </View>

            <View style={[styles.panel, { backgroundColor: c.panel }]}>
              <Text style={[styles.panelTitle, { color: c.text }]}>Join a household</Text>
              <TextInput
                value={joinCode}
                onChangeText={(value) => setJoinCode(value.toUpperCase())}
                placeholder="Invite code"
                placeholderTextColor={c.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={16}
                returnKeyType="done"
                onSubmitEditing={joinHousehold}
                style={inputStyle}
              />
              <Pressable
                onPress={joinHousehold}
                disabled={busy || !joinCode.trim()}
                style={[styles.primaryButton, { backgroundColor: c.accent, opacity: busy || !joinCode.trim() ? 0.55 : 1 }]}
              >
                <Text style={[styles.buttonText, { color: c.onAccent }]}>Join household</Text>
              </Pressable>
            </View>

            {(error || householdError) && (
              <Text style={[styles.message, { color: c.error }]}>{error ?? householdError}</Text>
            )}
            {notice && <Text style={[styles.message, { color: c.success }]}>{notice}</Text>}

            <Pressable onPress={signOut} disabled={busy} style={styles.signOutButton}>
              <Text style={[styles.signOutText, { color: c.accent }]}>Sign out</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const lightColors = {
  background: '#f6f7f9',
  panel: '#ffffff',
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
  background: '#101216',
  panel: '#1b1e24',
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
  safeArea: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1, padding: 20, alignItems: 'center' },
  content: { width: '100%', maxWidth: 680, gap: 14, paddingBottom: 24 },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 15, textAlign: 'center', marginBottom: 4 },
  householdCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  householdInfo: { flex: 1, gap: 4 },
  householdName: { fontSize: 16, fontWeight: '700' },
  inviteCode: { fontSize: 13 },
  smallButton: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9, borderWidth: 1 },
  panel: { borderRadius: 14, padding: 16, gap: 10, marginTop: 4 },
  panelTitle: { fontSize: 18, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
  primaryButton: { alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  message: { fontSize: 14, textAlign: 'center' },
  signOutButton: { alignItems: 'center', paddingVertical: 12 },
  signOutText: { fontSize: 14, fontWeight: '600' },
});

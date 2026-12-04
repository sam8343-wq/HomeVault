import { Redirect, router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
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

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export default function SignInScreen() {
  const { session, authLoading, authError } = useAuth();
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!authLoading && session) return <Redirect href="/" />;

  const submit = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (mode === 'signUp' && password.length < 6) {
      setError('Use a password with at least 6 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    if (mode === 'signIn') {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      setBusy(false);
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.replace('/');
      return;
    }

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: { emailRedirectTo: Linking.createURL('auth/callback') },
    });
    setBusy(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    if (data.session) {
      router.replace('/');
    } else {
      setNotice('Check your email and tap the confirmation link to finish signing in.');
      setMode('signIn');
    }
  };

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
          <View style={styles.card}>
            <Text style={[styles.title, { color: c.text }]}>HomeVault</Text>
            <Text style={[styles.subtitle, { color: c.muted }]}>
              {mode === 'signIn'
                ? 'Sign in to your household inventory.'
                : 'Create an account to start a shared household inventory.'}
            </Text>

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              style={inputStyle}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={c.muted}
              secureTextEntry
              textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
              returnKeyType="go"
              onSubmitEditing={submit}
              style={inputStyle}
            />

            {(error || authError) && (
              <Text style={[styles.message, { color: c.error }]}>
                {error ?? authError}
              </Text>
            )}
            {notice && (
              <Text style={[styles.message, { color: c.success }]}>{notice}</Text>
            )}

            <Pressable
              onPress={submit}
              disabled={busy}
              style={[styles.primaryButton, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]}
            >
              <Text style={[styles.buttonText, { color: c.onAccent }]}>
                {busy
                  ? 'Please wait…'
                  : mode === 'signIn'
                    ? 'Sign in'
                    : 'Create account'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setMode((current) => (current === 'signIn' ? 'signUp' : 'signIn'));
                setError(null);
                setNotice(null);
              }}
              style={styles.modeButton}
            >
              <Text style={[styles.modeText, { color: c.accent }]}>
                {mode === 'signIn'
                  ? 'New to HomeVault? Create an account'
                  : 'Already have an account? Sign in'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const lightColors = {
  background: '#f6f7f9',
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
  field: '#1b1e24',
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
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    gap: 14,
    padding: 24,
    borderRadius: 18,
    backgroundColor: 'transparent',
  },
  title: { fontSize: 32, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 15, textAlign: 'center', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  message: { fontSize: 14, textAlign: 'center' },
  primaryButton: {
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: 10,
    marginTop: 4,
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
  modeButton: { alignItems: 'center', paddingVertical: 8 },
  modeText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});



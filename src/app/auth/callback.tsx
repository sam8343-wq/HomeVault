import type { EmailOtpType } from '@supabase/supabase-js';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { supabase } from '@/lib/supabase';

export default function AuthCallbackScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const url = Linking.useLinkingURL();
  const processedUrl = useRef<string | null>(null);
  const [status, setStatus] = useState('Completing sign-in…');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url || processedUrl.current === url) return;
    processedUrl.current = url;

    void (async () => {
      try {
        const parsed = new URL(url);
        const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const get = (key: string) => parsed.searchParams.get(key) ?? fragment.get(key);
        const authError = get('error_description') ?? get('error');
        if (authError) throw new Error(authError);

        const code = get('code');
        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else {
          const tokenHash = get('token_hash');
          const type = get('type');
          const accessToken = get('access_token');
          const refreshToken = get('refresh_token');

          if (tokenHash && type) {
            const { error: verifyError } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: type as EmailOtpType,
            });
            if (verifyError) throw verifyError;
          } else if (accessToken && refreshToken) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (sessionError) throw sessionError;
          } else {
            throw new Error('This sign-in link is invalid or has expired.');
          }
        }

        router.replace('/');
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not complete sign-in.');
        setStatus('Sign-in could not be completed.');
      }
    })();
  }, [url]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
      <View style={styles.content}>
        {!error && <ActivityIndicator />}
        <Text style={[styles.title, { color: c.text }]}>{status}</Text>
        {error && <Text style={[styles.error, { color: c.error }]}>{error}</Text>}
      </View>
    </SafeAreaView>
  );
}

const lightColors = { background: '#f6f7f9', text: '#15181d', error: '#b42318' };
const darkColors = { background: '#101216', text: '#f2f3f5', error: '#ff8a80' };
const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  error: { fontSize: 15, textAlign: 'center' },
});


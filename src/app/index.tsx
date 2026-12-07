import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';

import { useAuth } from '@/providers/auth-provider';

export default function IndexRoute() {
  const { session, authLoading, currentHousehold, householdsLoading } = useAuth();
  const dark = useColorScheme() === 'dark';

  if (authLoading || (session && householdsLoading)) {
    return (
      <View style={[styles.loading, { backgroundColor: dark ? '#101216' : '#f6f7f9' }]}>
        <ActivityIndicator color={dark ? '#6d93ff' : '#1f4fd8'} />
      </View>
    );
  }

  if (!session) return <Redirect href="/sign-in" />;
  if (!currentHousehold) return <Redirect href="/households" />;
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

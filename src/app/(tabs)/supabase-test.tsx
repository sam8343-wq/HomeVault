
import { useEffect, useState } from 'react';

import {
    ActivityIndicator,
    StyleSheet,
    Text,
    View,
} from 'react-native';

import { supabase } from '../../lib/supabase';

export default function SupabaseTestScreen() {
    const [status, setStatus] = useState('Connecting to Supabase...');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let mounted = true;

        async function testConnection() {
            setLoading(true);
            setStatus('Connecting to Supabase...');

            // Stop waiting after 15 seconds.
            const timeout = new Promise((_, reject) => {
                setTimeout(() => {
                    reject(new Error('Connection timed out after 15 seconds.'));
                }, 15000);
            });

            try {
                const request = supabase
                    .from('households')
                    .select('id')
                    .limit(1);

                const { data, error } = await Promise.race([
                    request,
                    timeout,
                ]) as Awaited<typeof request>;

                if (!mounted) return;

                if (error) {
                    console.error('Supabase error:', error);

                    setStatus(
                        `Database request failed:\n${error.message}`
                    );
                } else {
                    console.log('Supabase connection successful:', data);

                    setStatus(
                        `Successfully connected to Supabase!\n\nRows returned: ${data.length}`
                    );
                }
            } catch (error) {
                if (!mounted) return;

                const message = error instanceof Error
                    ? error.message
                    : 'An unknown error occurred.';

                console.error('Connection error:', error);

                setStatus(`Connection failed:\n${message}`);
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        }

        testConnection();

        return () => {
            mounted = false;
        };
    }, []);

    return (
        <View style={styles.container}>
            <Text style={styles.title}>HomeVault</Text>

            <Text style={styles.subtitle}>
                Supabase Connection Test
            </Text>

            {loading && (
                <ActivityIndicator size="large" />
            )}

            <Text style={styles.status}>
                {status}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
        backgroundColor: '#FFFFFF',
    },

    title: {
        fontSize: 32,
        fontWeight: 'bold',
        marginBottom: 10,
    },

    subtitle: {
        fontSize: 18,
        marginBottom: 30,
    },

    status: {
        fontSize: 16,
        textAlign: 'center',
        marginTop: 20,
    },
});



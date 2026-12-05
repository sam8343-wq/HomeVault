import type { UserAttributes } from '@supabase/supabase-js';
import { useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Appearance,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { deleteItemAttachmentFiles } from '@/lib/item-attachments';
import { deleteItemPhoto } from '@/lib/item-photos';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

// Set this to your privacy policy link. The row stays hidden while it is empty.
const PRIVACY_POLICY_URL = '';

// Keep these keys stable so user preferences survive app updates.
const THEME_KEY = 'theme-preference';
const NOTIFICATIONS_KEY = 'notifications-enabled';

type ThemePreference = 'system' | 'light' | 'dark';
type EditField = 'name' | 'email' | 'password';
type Message = { kind: 'error' | 'success'; text: string } | null;

const THEME_OPTIONS: { key: ThemePreference; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

const FIELD_LABEL: Record<EditField, string> = {
  name: 'Display name',
  email: 'New email address',
  password: 'New password',
};

export default function SettingsScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const router = useRouter();
  const { currentHousehold } = useAuth();
  const householdId = currentHousehold?.id;

  const [theme, setTheme] = useState<ThemePreference>('system');
  const [notificationsOn, setNotificationsOn] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  useEffect(() => {
    let active = true;

    void Promise.all([
      AsyncStorage.getItem(THEME_KEY),
      AsyncStorage.getItem(NOTIFICATIONS_KEY),
    ])
      .then(([savedTheme, savedNotifications]) => {
        if (!active) return;

        const preference: ThemePreference =
          savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'system';
        setTheme(preference);
        setNotificationsOn(savedNotifications === 'true');
        Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
      })
      .catch((error: unknown) => {
        console.warn('Unable to load settings preferences.', error);
      });

    return () => {
      active = false;
    };
  }, []);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [editing, setEditing] = useState<EditField | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDraft, setConfirmDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [accountMessage, setAccountMessage] = useState<Message>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [dataMessage, setDataMessage] = useState<Message>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void supabase.auth.getUser().then(({ data }) => {
        if (!active || !data.user) return;
        setEmail(data.user.email ?? '');
        const name = data.user.user_metadata?.display_name;
        setDisplayName(typeof name === 'string' ? name : '');
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const chooseTheme = (next: ThemePreference) => {
    setTheme(next);
    void AsyncStorage.setItem(THEME_KEY, next).catch((error: unknown) => {
      console.warn('Unable to save the theme preference.', error);
    });
    Appearance.setColorScheme(next === 'system' ? 'auto' : next);
  };

  const startEdit = (field: EditField) => {
    setEditing(field);
    setDraft(field === 'name' ? displayName : field === 'email' ? email : '');
    setConfirmDraft('');
    setAccountMessage(null);
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft('');
    setConfirmDraft('');
  };

  const failAccount = (text: string) => setAccountMessage({ kind: 'error', text });

  const saveEdit = async () => {
    if (!editing || saving) return;
    const value = draft.trim();
    let attributes: UserAttributes;

    if (editing === 'name') {
      if (!value) return failAccount('Enter a display name.');
      attributes = { data: { display_name: value } };
    } else if (editing === 'email') {
      if (!/^\S+@\S+\.\S+$/.test(value)) return failAccount('Enter a valid email address.');
      if (value.toLowerCase() === email.toLowerCase()) {
        return failAccount('That is already your email address.');
      }
      attributes = { email: value };
    } else {
      if (draft.length < 8) return failAccount('Use at least 8 characters for your password.');
      if (draft !== confirmDraft) return failAccount('The passwords do not match.');
      attributes = { password: draft };
    }

    setSaving(true);
    setAccountMessage(null);
    const { error } = await supabase.auth.updateUser(attributes);
    setSaving(false);

    if (error) {
      failAccount(error.message);
      return;
    }

    if (editing === 'name') {
      setDisplayName(value);
      setAccountMessage({ kind: 'success', text: 'Display name updated.' });
    } else if (editing === 'email') {
      setAccountMessage({
        kind: 'success',
        text: `We sent a confirmation link to ${value}. Your email changes once you confirm it.`,
      });
    } else {
      setAccountMessage({ kind: 'success', text: 'Password updated.' });
    }
    cancelEdit();
  };

  const toggleNotifications = (value: boolean) => {
    setNotificationsOn(value);
    void AsyncStorage.setItem(NOTIFICATIONS_KEY, value ? 'true' : 'false').catch(
      (error: unknown) => {
        console.warn('Unable to save the notifications preference.', error);
      }
    );
  };

  const cameraStatus = !cameraPermission
    ? 'Checking…'
    : cameraPermission.granted
      ? 'Allowed'
      : cameraPermission.canAskAgain
        ? 'Not allowed yet'
        : 'Blocked';
  const cameraAction = !cameraPermission
    ? ''
    : cameraPermission.granted
      ? 'Manage'
      : cameraPermission.canAskAgain
        ? 'Allow'
        : 'Open settings';

  const onPressCamera = () => {
    if (!cameraPermission) return;
    if (!cameraPermission.granted && cameraPermission.canAskAgain) {
      void requestCameraPermission();
    } else {
      void Linking.openSettings();
    }
  };

  // Delete all data
  const cancelDelete = () => {
    setConfirmingDelete(false);
    setDeleteText('');
  };

  const deleteAllData = async () => {
    if (!householdId || deleting) return;
    setDeleting(true);
    setDataMessage(null);

    const stop = (text: string) => {
      setDeleting(false);
      setDataMessage({ kind: 'error', text });
    };

    const attachmentResult = await supabase
      .from('item_attachments')
      .select('storage_path')
      .eq('household_id', householdId);
    if (attachmentResult.error) {
      return stop(`Could not prepare receipt cleanup: ${attachmentResult.error.message}`);
    }

    try {
      await deleteItemAttachmentFiles((attachmentResult.data ?? []).map((row) => row.storage_path));
    } catch (cleanupError) {
      return stop(
        cleanupError instanceof Error
          ? `Could not remove receipt attachments: ${cleanupError.message}`
          : 'Could not remove receipt attachments.'
      );
    }

    const itemResult = await supabase
      .from('items')
      .delete()
      .eq('household_id', householdId)
      .select('id, photo_path');
    if (itemResult.error) return stop(`Could not delete items: ${itemResult.error.message}`);

    const roomResult = await supabase
      .from('rooms')
      .delete()
      .eq('household_id', householdId)
      .select('id');
    if (roomResult.error) {
      return stop(`Items were deleted, but rooms could not be: ${roomResult.error.message}`);
    }

    const photoPaths = (itemResult.data ?? [])
      .map((row) => row.photo_path)
      .filter((path): path is string => Boolean(path));
    await Promise.allSettled(photoPaths.map((path) => deleteItemPhoto(path)));

    setDeleting(false);
    cancelDelete();
    setDataMessage({
      kind: 'success',
      text: `Deleted ${itemResult.data?.length ?? 0} items and ${roomResult.data?.length ?? 0} rooms.`,
    });
  };

  const logOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      failAccount(`Could not log out: ${error.message}`);
      return;
    }
    router.replace('/sign-in');
  };

  const confirmLogOut = () => {
    Alert.alert('Log out?', 'You will need to sign in again to see your household.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void logOut() },
    ]);
  };

  const inputStyle = [
    styles.input,
    { color: c.text, borderColor: c.border, backgroundColor: c.field },
  ];

  const accountRows: { key: EditField; label: string; value: string; action: string }[] = [
    { key: 'name', label: 'Display name', value: displayName || 'Not set', action: displayName ? 'Change' : 'Add' },
    { key: 'email', label: 'Email', value: email || '—', action: 'Change' },
    { key: 'password', label: 'Password', value: '••••••••', action: 'Change' },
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
              Settings
            </ThemedText>

            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Appearance</ThemedText>
              <View style={styles.chipRow}>
                {THEME_OPTIONS.map((option) => {
                  const active = theme === option.key;
                  return (
                    <Pressable
                      key={option.key}
                      onPress={() => chooseTheme(option.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? c.accent : c.field,
                          borderColor: active ? c.accent : c.border,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? c.onAccent : c.text }}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.helper, { color: c.muted }]}>
                System follows your phone’s light or dark setting.
              </Text>
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Account</ThemedText>

              {accountRows.map((row) =>
                editing === row.key ? (
                  <View key={row.key} style={styles.editBox}>
                    <Text style={[styles.fieldLabel, { color: c.text }]}>{FIELD_LABEL[row.key]}</Text>
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      placeholder={FIELD_LABEL[row.key]}
                      placeholderTextColor={c.muted}
                      secureTextEntry={row.key === 'password'}
                      autoCapitalize={row.key === 'name' ? 'words' : 'none'}
                      autoCorrect={false}
                      autoComplete={
                        row.key === 'name' ? 'name' : row.key === 'email' ? 'email' : 'new-password'
                      }
                      keyboardType={row.key === 'email' ? 'email-address' : 'default'}
                      maxLength={row.key === 'name' ? 100 : 200}
                      style={inputStyle}
                    />
                    {row.key === 'password' && (
                      <TextInput
                        value={confirmDraft}
                        onChangeText={setConfirmDraft}
                        placeholder="Confirm new password"
                        placeholderTextColor={c.muted}
                        secureTextEntry
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="new-password"
                        maxLength={200}
                        style={inputStyle}
                      />
                    )}
                    <View style={styles.buttonRow}>
                      <View style={styles.flex}>
                        <ActionButton label="Cancel" variant="secondary" onPress={cancelEdit} colors={c} />
                      </View>
                      <View style={styles.flex}>
                        <ActionButton
                          label={saving ? 'Saving…' : 'Save'}
                          onPress={saveEdit}
                          disabled={saving || !draft.trim()}
                          colors={c}
                        />
                      </View>
                    </View>
                  </View>
                ) : (
                  <ValueRow
                    key={row.key}
                    label={row.label}
                    value={row.value}
                    action={row.action}
                    onPress={() => startEdit(row.key)}
                    colors={c}
                  />
                )
              )}

              {accountMessage && (
                <Text
                  style={[
                    styles.message,
                    { color: accountMessage.kind === 'error' ? c.error : c.success },
                  ]}
                >
                  {accountMessage.text}
                </Text>
              )}
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Notifications</ThemedText>
              <View style={styles.valueRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowValue, { color: c.text }]}>Allow notifications</Text>
                  <Text style={[styles.helper, { color: c.muted }]}>
                    Get reminders and updates from HomeVault.
                  </Text>
                </View>
                <Switch
                  value={notificationsOn}
                  onValueChange={toggleNotifications}
                  trackColor={{ true: c.accent }}
                  accessibilityLabel="Allow notifications"
                />
              </View>
              <ValueRow
                label="System notification settings"
                value="Choose which alerts your phone shows"
                action="Open"
                onPress={() => void Linking.openSettings()}
                colors={c}
              />
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Privacy and permissions</ThemedText>
              <Text style={[styles.helper, { color: c.muted }]}>
                Your rooms, items and photos belong to your household and are visible to everyone in it.
              </Text>
              <ValueRow
                label="Camera"
                value={cameraStatus}
                action={cameraAction}
                onPress={onPressCamera}
                colors={c}
              />
              <Text style={[styles.helper, { color: c.muted }]}>
                HomeVault uses the camera only when you add a photo to an item.
              </Text>
              <ValueRow
                label="App permissions"
                value="Review everything HomeVault can access"
                action="Open"
                onPress={() => void Linking.openSettings()}
                colors={c}
              />
              {PRIVACY_POLICY_URL ? (
                <ValueRow
                  label="Privacy policy"
                  value="Read how your data is handled"
                  action="Open"
                  onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
                  colors={c}
                />
              ) : null}
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Your data</ThemedText>
              <Text style={[styles.helper, { color: c.muted }]}>
                Delete every room, item and photo in this household. Categories and your account are kept.
              </Text>

              {confirmingDelete ? (
                <View style={styles.editBox}>
                  <Text style={[styles.message, { color: c.error }]}>
                    This deletes everything for everyone in this household and cannot be undone.
                  </Text>
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Type DELETE to confirm</Text>
                  <TextInput
                    value={deleteText}
                    onChangeText={setDeleteText}
                    placeholder="DELETE"
                    placeholderTextColor={c.muted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    style={inputStyle}
                  />
                  <View style={styles.buttonRow}>
                    <View style={styles.flex}>
                      <ActionButton label="Cancel" variant="secondary" onPress={cancelDelete} colors={c} />
                    </View>
                    <View style={styles.flex}>
                      <ActionButton
                        label={deleting ? 'Deleting…' : 'Delete all data'}
                        variant="dangerSolid"
                        onPress={deleteAllData}
                        disabled={deleting || deleteText.trim() !== 'DELETE' || !householdId}
                        colors={c}
                      />
                    </View>
                  </View>
                </View>
              ) : (
                <ActionButton
                  label="Delete all data"
                  variant="danger"
                  onPress={() => {
                    setDataMessage(null);
                    setConfirmingDelete(true);
                  }}
                  disabled={!householdId}
                  colors={c}
                />
              )}

              {dataMessage && (
                <Text
                  style={[styles.message, { color: dataMessage.kind === 'error' ? c.error : c.success }]}
                >
                  {dataMessage.text}
                </Text>
              )}
            </ThemedView>

            <ActionButton label="Log out" variant="secondary" onPress={confirmLogOut} colors={c} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

type Colors = typeof lightColors;

function ValueRow({
  label,
  value,
  action,
  onPress,
  colors,
}: {
  label: string;
  value: string;
  action: string;
  onPress: () => void;
  colors: Colors;
}) {
  return (
    <View style={styles.valueRow}>
      <View style={styles.flex}>
        <Text style={[styles.rowLabel, { color: colors.muted }]}>{label}</Text>
        <Text style={[styles.rowValue, { color: colors.text }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
      {action ? (
        <Pressable
          onPress={onPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${action} ${label.toLowerCase()}`}
        >
          <Text style={[styles.link, { color: colors.accent }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  colors,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'dangerSolid';
  disabled?: boolean;
  colors: Colors;
}) {
  const filled = variant === 'primary' || variant === 'dangerSolid';
  const tone = variant === 'danger' || variant === 'dangerSolid' ? colors.error : colors.accent;
  const borderColor = variant === 'secondary' ? colors.border : tone;
  const textColor = filled ? colors.onAccent : variant === 'secondary' ? colors.text : tone;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[
        styles.button,
        { backgroundColor: filled ? tone : 'transparent', borderColor, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </Pressable>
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderRadius: 999 },
  helper: { fontSize: 13, lineHeight: 18 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 16, fontWeight: '600', marginTop: 2 },
  link: { fontSize: 16, fontWeight: '600' },
  editBox: { gap: 10 },
  fieldLabel: { fontSize: 14, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  buttonRow: { flexDirection: 'row', gap: 8 },
  button: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  message: { fontSize: 14, lineHeight: 20 },
});

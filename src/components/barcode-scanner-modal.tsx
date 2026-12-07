import { useEffect, useRef } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';

type Colors = {
  background: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
};

type Props = {
  visible: boolean;
  colors: Colors;
  onClose: () => void;
  onScanned: (value: string, format: string) => void;
};

const PRODUCT_BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'itf14',
  'code128',
  'code39',
  'code93',
  'codabar',
];

export function BarcodeScannerModal({ visible, colors, onClose, onScanned }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);

  useEffect(() => {
    if (visible) scanned.current = false;
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
          {!permission ? (
            <View style={styles.centered}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : !permission.granted ? (
            <View style={styles.centered}>
              <Text style={[styles.title, { color: colors.text }]}>Camera access needed</Text>
              <Text style={[styles.body, { color: colors.muted }]}>Allow camera access to scan a product barcode.</Text>
              {permission.canAskAgain ? (
                <Pressable onPress={() => void requestPermission()} style={[styles.button, { backgroundColor: colors.accent }]}>
                  <Text style={{ color: colors.onAccent, fontWeight: '600' }}>Allow camera</Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => void Linking.openSettings()} style={[styles.button, { backgroundColor: colors.accent }]}>
                  <Text style={{ color: colors.onAccent, fontWeight: '600' }}>Open settings</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose} accessibilityRole="button" style={styles.cancel}>
                <Text style={{ color: colors.text }}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <Text style={[styles.headerText, { color: colors.text }]}>Scan a product barcode</Text>
                <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              </View>
              <View style={styles.cameraFrame}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: PRODUCT_BARCODE_TYPES }}
                  onBarcodeScanned={({ data, type }) => {
                    if (scanned.current) return;
                    scanned.current = true;
                    onScanned(data, type);
                  }}
                />
                <View pointerEvents="none" style={styles.finder} />
              </View>
              <Text style={[styles.hint, { color: colors.muted }]}>Place the barcode inside the frame.</Text>
            </>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  title: { fontSize: 21, fontWeight: '700' },
  body: { fontSize: 15, textAlign: 'center' },
  button: { borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  cancel: { paddingHorizontal: 20, paddingVertical: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  headerText: { fontSize: 18, fontWeight: '700' },
  cameraFrame: { flex: 1, marginHorizontal: 16, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' },
  finder: { position: 'absolute', top: '38%', left: '8%', right: '8%', height: 110, borderWidth: 2, borderColor: '#ffffff', borderRadius: 12 },
  hint: { textAlign: 'center', padding: 18 },
});

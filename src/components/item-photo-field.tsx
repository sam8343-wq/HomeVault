import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';

type Colors = {
  field: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  error: string;
};

type Props = {
  /** Local file URI of the captured photo, or null when there is none. */
  uri: string | null;
  onChange: (uri: string | null) => void;
  colors: Colors;
};

export function ItemPhotoField({ uri, onChange, colors }: Props) {
  const [open, setOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const cameraRef = useRef<CameraView>(null);

  const openCamera = () => {
    setCaptured(null);
    setCaptureError(null);
    setReady(false);
    setOpen(true);
  };

  const closeCamera = () => {
    setOpen(false);
    setCaptured(null);
  };

  const takePhoto = async () => {
    if (!cameraRef.current || !ready || capturing) return;
    setCapturing(true);
    setCaptureError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.6 });
      if (photo?.uri) {
        setCaptured(photo.uri);
      } else {
        setCaptureError('The camera did not return a photo. Try again.');
      }
    } catch {
      setCaptureError('Could not take the photo. Try again.');
    } finally {
      setCapturing(false);
    }
  };

  const usePhoto = () => {
    if (captured) onChange(captured);
    closeCamera();
  };

  return (
    <View>
      {uri ? (
        <View style={styles.previewRow}>
          <Image source={{ uri }} style={[styles.thumb, { borderColor: colors.border }]} />
          <View style={styles.previewActions}>
            <Pressable
              onPress={openCamera}
              accessibilityRole="button"
              accessibilityLabel="Retake photo"
              style={[styles.smallButton, { backgroundColor: colors.field, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.text }}>Retake photo</Text>
            </Pressable>
            <Pressable
              onPress={() => onChange(null)}
              accessibilityRole="button"
              accessibilityLabel="Remove photo"
              style={[styles.smallButton, { backgroundColor: colors.field, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.error }}>Remove photo</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={openCamera}
          accessibilityRole="button"
          accessibilityLabel="Add photo"
          style={[styles.addButton, { backgroundColor: colors.field, borderColor: colors.border }]}
        >
          <Text style={[styles.addTitle, { color: colors.text }]}>Add photo</Text>
          <Text style={{ color: colors.muted }}>Take a picture of the item</Text>
        </Pressable>
      )}

      <Modal visible={open} animationType="slide" onRequestClose={closeCamera}>
        <SafeAreaProvider>
          <SafeAreaView style={styles.modalRoot}>
            {!permission ? (
              <View style={styles.centered}>
                <ActivityIndicator color="#ffffff" />
              </View>
            ) : !permission.granted ? (
              <View style={styles.centered}>
                <Text style={styles.permissionTitle}>Camera access needed</Text>
                <Text style={styles.permissionBody}>
                  Allow camera access to take a photo of this item.
                </Text>
                {permission.canAskAgain ? (
                  <Pressable
                    onPress={requestPermission}
                    accessibilityRole="button"
                    style={[styles.primaryButton, { backgroundColor: colors.accent }]}
                  >
                    <Text style={{ color: colors.onAccent, fontWeight: '600' }}>Allow camera</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => void Linking.openSettings()}
                    accessibilityRole="button"
                    style={[styles.primaryButton, { backgroundColor: colors.accent }]}
                  >
                    <Text style={{ color: colors.onAccent, fontWeight: '600' }}>Open settings</Text>
                  </Pressable>
                )}
                <Pressable onPress={closeCamera} accessibilityRole="button" style={styles.textButton}>
                  <Text style={styles.whiteText}>Cancel</Text>
                </Pressable>
              </View>
            ) : captured ? (
              <>
                <Image source={{ uri: captured }} style={styles.camera} resizeMode="contain" />
                <View style={styles.bottomBar}>
                  <Pressable onPress={() => setCaptured(null)} accessibilityRole="button" style={styles.textButton}>
                    <Text style={styles.whiteText}>Retake</Text>
                  </Pressable>
                  <Pressable
                    onPress={usePhoto}
                    accessibilityRole="button"
                    style={[styles.primaryButton, { backgroundColor: colors.accent }]}
                  >
                    <Text style={{ color: colors.onAccent, fontWeight: '600' }}>Use photo</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.topBar}>
                  <Pressable onPress={closeCamera} accessibilityRole="button" style={styles.textButton}>
                    <Text style={styles.whiteText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
                    accessibilityRole="button"
                    accessibilityLabel="Switch camera"
                    style={styles.textButton}
                  >
                    <Text style={styles.whiteText}>Flip</Text>
                  </Pressable>
                </View>

                <CameraView
                  ref={cameraRef}
                  style={styles.camera}
                  facing={facing}
                  onCameraReady={() => setReady(true)}
                />

                {captureError && <Text style={styles.errorText}>{captureError}</Text>}

                <View style={styles.bottomBar}>
                  <Pressable
                    onPress={takePhoto}
                    disabled={!ready || capturing}
                    accessibilityRole="button"
                    accessibilityLabel="Take photo"
                    accessibilityState={{ disabled: !ready || capturing }}
                    style={[styles.shutterOuter, { opacity: !ready || capturing ? 0.5 : 1 }]}
                  >
                    <View style={styles.shutterInner} />
                  </Pressable>
                </View>
              </>
            )}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  addButton: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 16, alignItems: 'center', gap: 2 },
  addTitle: { fontSize: 16, fontWeight: '600' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 96, height: 96, borderRadius: 12, borderWidth: 1 },
  previewActions: { flex: 1, gap: 8 },
  smallButton: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center' },

  modalRoot: { flex: 1, backgroundColor: '#000000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  permissionTitle: { color: '#ffffff', fontSize: 20, fontWeight: '700' },
  permissionBody: { color: '#c8ccd4', fontSize: 15, textAlign: 'center', marginBottom: 8 },
  camera: { flex: 1 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  textButton: { paddingHorizontal: 16, paddingVertical: 12 },
  whiteText: { color: '#ffffff', fontSize: 16 },
  primaryButton: { borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  errorText: { color: '#ff8a80', textAlign: 'center', paddingTop: 8 },
  shutterOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#ffffff' },
});
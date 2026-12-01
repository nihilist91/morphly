import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from '@/components/kit';
import { Button, EmptyState, IconButton, T } from '@/components/ui';
import { parseScanned } from '@/engine/qr';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { radius, useTheme } from '@/theme';

export default function ScanScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [perm, request] = useCameraPermissions();
  const [hit, setHit] = useState<{ data: string; type: string } | null>(null);
  const [torch, setTorch] = useState(false);

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted)
    return (
      <View style={{ flex: 1, justifyContent: 'center', paddingTop: insets.top }}>
        <EmptyState icon="camera-outline" title={t('scan.title')} body={t('scan.permission')} action={t('scan.grant')} onAction={request} />
      </View>
    );

  const onScan = (r: BarcodeScanningResult) => {
    if (hit) return;
    haptic.success();
    setHit({ data: r.data, type: r.type });
  };

  const parsed = hit ? parseScanned(hit.data) : null;
  const copy = (s: string) => Clipboard.setStringAsync(s).then(() => toast(t('common.copied')));

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'ean8', 'code128', 'code39', 'upc_a', 'upc_e', 'datamatrix', 'pdf417', 'aztec', 'itf14'] }} onBarcodeScanned={hit ? undefined : onScan} />
      {!hit && (
        <View pointerEvents="none" style={styles.frameWrap}>
          <View style={[styles.frame, { borderColor: '#fff' }]} />
          <T style={{ color: '#fff', marginTop: 18, fontWeight: '600' }}>{t('scan.aim')}</T>
        </View>
      )}
      <View style={{ position: 'absolute', top: insets.top + 56, end: 16 }}>
        <IconButton icon={torch ? 'flash' : 'flash-outline'} label="torch" onPress={() => setTorch(!torch)} bg="rgba(0,0,0,0.45)" color="#fff" />
      </View>
      {hit && parsed && (
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: 20 + insets.bottom }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Ionicons name={parsed.kind === 'wifi' ? 'wifi' : parsed.kind === 'url' ? 'link' : hit.type === 'qr' ? 'qr-code' : 'barcode'} size={20} color={c.primary} />
            <T v="label" muted>
              {parsed.kind === 'wifi' ? t('scan.wifi', { ssid: parsed.fields.ssid }) : hit.type.toUpperCase()}
            </T>
          </View>
          <T selectable style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={6}>
            {parsed.kind === 'wifi' ? parsed.fields.password || '—' : hit.data}
          </T>
          <View style={{ gap: 8, marginTop: 16 }}>
            {parsed.kind === 'url' && <Button title={t('scan.openLink')} icon="open-outline" onPress={() => Linking.openURL(hit.data)} />}
            {parsed.kind === 'phone' && <Button title={t('scan.call')} icon="call-outline" onPress={() => Linking.openURL(hit.data)} />}
            {parsed.kind === 'email' && <Button title={t('scan.email')} icon="mail-outline" onPress={() => Linking.openURL(hit.data)} />}
            {parsed.kind === 'geo' && <Button title={t('scan.map')} icon="map-outline" onPress={() => Linking.openURL(hit.data)} />}
            {parsed.kind === 'wifi' && parsed.fields.password ? <Button title={t('scan.copyPassword')} icon="key-outline" onPress={() => copy(parsed.fields.password)} /> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={t('common.copy')} icon="copy-outline" kind="soft" onPress={() => copy(hit.data)} style={{ flex: 1 }} />
              <Button title={t('scan.again')} icon="scan" kind="soft" onPress={() => setHit(null)} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frameWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 250, height: 250, borderWidth: 3, borderRadius: 28 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
});

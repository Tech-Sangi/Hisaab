import { useEffect, useRef } from 'react';
import { Linking, Modal, Pressable, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Button, Txt } from '../../ui/kit';
import { radius, space } from '../../ui/theme';

/* The codes printed on packaged goods in Nepali shops (EAN/UPC) plus the label printers' Code 128/39 and QR. */
const TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'];

/*
 * Scan a product's barcode instead of typing its name. The camera is asked for only when someone taps
 * Scan, and nothing is recorded or sent: the code is matched against the product codes already loaded.
 */
export function ScanSheet({ visible, onClose, onCode }: { visible: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const { t, colors } = useApp();
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const done = useRef(false);
  useEffect(() => { if (visible) { done.current = false; if (permission && !permission.granted && permission.canAskAgain) ask(); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={{ flex: 1, backgroundColor: '#0b100d' }}>
      {permission?.granted
        ? <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: TYPES }}
            onBarcodeScanned={({ data }) => { if (done.current || !data) return; done.current = true; onCode(data.trim()); }}/>
        : <View style={{ flex: 1, justifyContent: 'center', padding: space.xl, gap: space.lg }}>
            <Txt size="title" weight="bold" color="#ffffff">{t('Scan with the camera', 'क्यामेराले स्क्यान गर्नुहोस्')}</Txt>
            <Txt color="#c9d6cd">{permission && !permission.canAskAgain
              ? t('Camera access is turned off for Hisaab. Turn it on in the phone’s settings to scan barcodes, or type the product name instead.', 'Hisaab लाई क्यामेरा अनुमति छैन। फोनको सेटिङमा खोल्नुहोस्, वा वस्तुको नाम लेख्नुहोस्।')
              : t('Hisaab uses the camera only while this screen is open, to read the barcode. Nothing is recorded.', 'यो स्क्रिन खुला हुँदा मात्र बारकोड पढ्न क्यामेरा चल्छ। केही रेकर्ड हुँदैन।')}</Txt>
            {permission && !permission.canAskAgain
              ? <Button variant="light" title={t('Open settings', 'सेटिङ खोल्नुहोस्')} onPress={() => Linking.openSettings()}/>
              : <Button variant="light" title={t('Allow camera', 'क्यामेरा अनुमति दिनुहोस्')} onPress={() => ask()}/>}
          </View>}
      {permission?.granted && <View pointerEvents="none" style={{ position: 'absolute', left: space.xl, right: space.xl, top: '35%', height: 160, borderRadius: radius.lg, borderWidth: 3, borderColor: '#c8f169' }}/>}
      {permission?.granted && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 96, alignItems: 'center' }}>
        <Txt weight="semibold" color="#ffffff">{t('Point at the barcode on the pack', 'प्याकेटको बारकोडतिर देखाउनुहोस्')}</Txt>
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Close the scanner', 'स्क्यानर बन्द गर्नुहोस्')} onPress={onClose} hitSlop={8}
        style={{ position: 'absolute', top: insets.top + space.md, right: space.lg, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
        <X size={24} color={colors.onForest}/>
      </Pressable>
    </View>
  </Modal>;
}

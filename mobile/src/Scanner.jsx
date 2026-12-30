import React, { useRef } from 'react';
import { View, Text } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Button, styles as s } from './ui';

export default function Scanner({ onScan, close }) {
  const [permission, ask] = useCameraPermissions();
  const read = useRef(false);
  return <View style={s.stack}>
    <Text style={s.h2}>Scanner le QR code</Text>
    {permission?.granted ?
      <CameraView facing="back" style={{ width: '100%', aspectRatio: 1 }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => { if (!read.current) { read.current = true; onScan(data); } }}/> :
      permission?.canAskAgain ? <Button title="Autoriser la caméra" onPress={ask}/> :
        <Text style={s.body}>Vous pouvez aussi coller votre lien ou autoriser la caméra dans les réglages.</Text>}
    <Button title="Annuler" tone="white" onPress={close}/>
  </View>;
}

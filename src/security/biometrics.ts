import * as LocalAuthentication from 'expo-local-authentication';
import { Alert } from 'react-native';

export async function authenticateBiometrics(reason: string): Promise<boolean> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();

  if (!hasHardware || !isEnrolled) {
    Alert.alert(
      'Biometria não configurada',
      'Cadastre sua digital ou reconhecimento facial nas configurações do aparelho para acessar o cofre.'
    );
    return false;
  }

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'Cancelar',
    fallbackLabel: 'Usar PIN do aparelho',
    disableDeviceFallback: false,
  });

  return result.success;
}

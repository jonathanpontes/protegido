import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';

export function useVaultSecurity(onLock?: () => void) {
  const [isSecure] = useState(true);

  useEffect(() => {
    ScreenCapture.preventScreenCaptureAsync().catch(() => {});

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        if (onLock) onLock();
      }
    });

    return () => {
      subscription.remove();
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    };
  }, [onLock]);

  return { isSecure };
}

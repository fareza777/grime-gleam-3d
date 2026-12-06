import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.f7developer.grimegleam3d',
  appName: 'Grime & Gleam 3D',
  webDir: 'dist',
  backgroundColor: '#F5EFE4',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

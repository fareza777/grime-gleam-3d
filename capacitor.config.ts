import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.f7developer.grimegleam3d',
  appName: 'Grime & Gleam 3D',
  webDir: 'dist',
  backgroundColor: '#07060C',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#07060C',
    },
  },
};

export default config;

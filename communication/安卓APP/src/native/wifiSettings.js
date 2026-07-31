import { Capacitor, registerPlugin } from '@capacitor/core'

const WifiSettings = registerPlugin('WifiSettings')

export function isNativeWifiSettingsAvailable() {
  return Capacitor.isNativePlatform()
}
export async function openSystemWifiSettings() {
  if (!Capacitor.isNativePlatform()) {
    return { opened: false, mode: 'browser' }
  }
  return WifiSettings.open()
}

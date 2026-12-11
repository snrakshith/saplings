import * as Keychain from 'react-native-keychain';

/** Values are protected by the native Keychain/Keystore, never AsyncStorage. */
export const secureStorage = {
  async getItemAsync(key: string): Promise<string | null> {
    const result = await Keychain.getGenericPassword({ service: key });
    return result ? result.password : null;
  },
  async setItemAsync(key: string, value: string): Promise<void> {
    const result = await Keychain.setGenericPassword('saplings', value, {
      service: key,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    if (!result) throw new Error('Secure storage write failed');
  },
  async deleteItemAsync(key: string): Promise<void> {
    await Keychain.resetGenericPassword({ service: key });
  },
};

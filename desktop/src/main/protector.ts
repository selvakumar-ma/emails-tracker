import { safeStorage } from 'electron';
import type { KeyProtector } from '../../../core/storage/keys';

export const osKeyProtector: KeyProtector = {
  isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: (plain) => safeStorage.encryptStringAsync(plain),
  decrypt: async (encrypted) => (await safeStorage.decryptStringAsync(encrypted)).result,
};

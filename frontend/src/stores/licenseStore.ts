import { create } from 'zustand';
import { apiClient } from '../api/client';
import type { ApiEnvelope, LicenseStatus } from '../types';

interface LicenseStoreState {
  license: LicenseStatus | null;
  loading: boolean;
  setLicense: (license: LicenseStatus) => void;
  fetchLicenseStatus: () => Promise<LicenseStatus | null>;
  syncLicense: () => Promise<LicenseStatus>;
  activateLicense: (licenseKey: string) => Promise<LicenseStatus>;
}

export const useLicenseStore = create<LicenseStoreState>((set) => ({
  license: null,
  loading: false,

  setLicense: (license) => set({ license }),

  fetchLicenseStatus: async () => {
    set({ loading: true });
    try {
      const { data } = await apiClient.get<ApiEnvelope<LicenseStatus>>('/license/status');
      set({ license: data.data, loading: false });
      return data.data;
    } catch {
      set({ loading: false });
      return null;
    }
  },

  syncLicense: async () => {
    const { data } = await apiClient.post<ApiEnvelope<LicenseStatus>>('/license/sync');
    set({ license: data.data });
    return data.data;
  },

  activateLicense: async (licenseKey: string) => {
    const { data } = await apiClient.post<ApiEnvelope<LicenseStatus>>('/license/activate', {
      license_key: licenseKey.trim(),
    });
    set({ license: data.data });
    return data.data;
  },
}));

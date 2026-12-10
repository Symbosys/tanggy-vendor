import { create } from 'zustand';
import api from '../api';
import { AxiosError } from 'axios';
import { ToastAndroid } from 'react-native';
import { ErrorMessage } from '../../utils/utils';

export type FssaiMetadata = {
  fssaiType?: 'PERMANENT_LICENSE' | 'REGISTRATION_NUMBER' | 'AGREEMENT_90_DAYS';
  registrationNumber?: string;
  agreementSignedAt?: string;
  fssaiDeadline?: string;
  cycle?: number;
  agreed?: boolean;
};

export type VendorDocument = {
  aadhaarNumber?: string | null;
  panNumber?: string | null;
  fassaiNumber?: string | null;
  isAadhaarVerified?: boolean;
  isPanVerified?: boolean;
  isFassaiVerified?: boolean;
  reason?: FssaiMetadata | Record<string, any> | string | null;
};

export const getFssaiComplianceStatus = (doc: VendorDocument | null) => {
  if (!doc) return { isCompliant: false, isWarning: false, daysRemaining: 0, type: 'NONE' as const, cycle: 0, canRenewAgreement: true, isMaxCycleReached: false };

  let meta: FssaiMetadata = {};
  if (doc.reason) {
    if (typeof doc.reason === 'string') {
      try {
        meta = JSON.parse(doc.reason);
      } catch {
        meta = {};
      }
    } else {
      meta = doc.reason as FssaiMetadata;
    }
  }

  // If permanent license verified and not under agreement/temporary
  if (doc.isFassaiVerified && meta.fssaiType === 'PERMANENT_LICENSE') {
    return { isCompliant: true, isWarning: false, daysRemaining: 0, type: 'PERMANENT_LICENSE' as const, cycle: 0, canRenewAgreement: false, isMaxCycleReached: false };
  }

  // If fallback has normal 14-digit fassaiNumber without metadata, consider permanent
  if (doc.isFassaiVerified && doc.fassaiNumber && /^\d{14}$/.test(doc.fassaiNumber) && !meta.fssaiType) {
    return { isCompliant: true, isWarning: false, daysRemaining: 0, type: 'PERMANENT_LICENSE' as const, cycle: 0, canRenewAgreement: false, isMaxCycleReached: false };
  }

  if (meta.fssaiDeadline) {
    const deadlineTime = new Date(meta.fssaiDeadline).getTime();
    const now = Date.now();
    const isExpired = now > deadlineTime;
    const daysRemaining = Math.max(0, Math.ceil((deadlineTime - now) / (1000 * 60 * 60 * 24)));
    const cycle = meta.cycle || 1;
    const isAgreement = (meta.fssaiType || 'AGREEMENT_90_DAYS') === 'AGREEMENT_90_DAYS';
    const canRenewAgreement = isAgreement && cycle < 3;
    const isMaxCycleReached = isAgreement && cycle >= 3;

    return {
      isCompliant: !isExpired,
      isWarning: isExpired,
      daysRemaining,
      type: (meta.fssaiType || 'AGREEMENT_90_DAYS') as 'PERMANENT_LICENSE' | 'REGISTRATION_NUMBER' | 'AGREEMENT_90_DAYS',
      cycle,
      deadline: meta.fssaiDeadline,
      registrationNumber: meta.registrationNumber,
      canRenewAgreement,
      isMaxCycleReached,
    };
  }

  return { isCompliant: !!doc.isFassaiVerified, isWarning: false, daysRemaining: 0, type: 'NONE' as const, cycle: 0, canRenewAgreement: true, isMaxCycleReached: false };
};

type VendorDocumentStore = {
  document: VendorDocument | null;
  loading: boolean;
  error: string | null;

  fetchDocument: (id: string) => Promise<void>;
  verifyDocument: (data: Partial<VendorDocument>) => Promise<void>;
};

export const useVendorDocumentStore = create<VendorDocumentStore>((set,) => ({
  document: null,
  loading: false,
  error: null,

  fetchDocument: async (id) => {
    try {
      set({ loading: true, error: null });
      const res = await api.get(`/vendor/document/${id}`);
      set({ document: res.data.data, loading: false });
      console.log(res.data)
    } catch (err: unknown) {
      ErrorMessage(err as AxiosError | Error);
      throw err
    }
  },

  verifyDocument: async (data: Partial<VendorDocument>) => {
    try {
      set({ loading: true, error: null });
      const res = await api.post('/vendor/document/verify', data);
      set({ document: res.data.data, loading: false });
    } catch (err: unknown) {
      if (err instanceof AxiosError) {
       ToastAndroid.show(err.response?.data?.message || 'Failed to verify document', ToastAndroid.SHORT);
      } else {
        ToastAndroid.show('Something went wrong', ToastAndroid.SHORT);
      }
      throw err; // rethrow if you want component to handle Toast/alert
    }
  },
}));

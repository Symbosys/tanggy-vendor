export type SubscriptionType = 'DAILY' | 'MONTHLY';
export type VendorType = 'CLOUD' | 'BRAND' | 'BOTH';

export type VendorSubscriptionStatus = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export interface SubscriptionPlan {
  id: string;
  name: string;
  type: SubscriptionType;
  vendorType: VendorType;
  price: string | number;
  description?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CurrentSubscriptionData {
  isSubscribed: boolean;
  status: VendorSubscriptionStatus | null;
  subscription: SubscriptionPlan | null;
  vendorSubscription: {
    id: string;
    vendorId: string;
    subscriptionId: string;
    pricePaid: string;
    startDate?: string | null;
    endDate?: string | null;
    status: VendorSubscriptionStatus;
    createdAt?: string;
  } | null;
  remainingDays: number;
  remainingHours: number;
}

export interface PurchaseSubscriptionRequest {
  subscriptionId: string;
  paymentMethod: 'WALLET';
}

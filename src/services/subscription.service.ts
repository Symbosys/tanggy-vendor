import api from "../api/api";
import {
  SubscriptionPlan,
  CurrentSubscriptionData,
  PurchaseSubscriptionRequest,
} from "../types/subscription.types";

/**
 * Fetch all available active subscription plans for vendors
 */
export const fetchAvailableSubscriptionPlans = async (): Promise<SubscriptionPlan[]> => {
  const res = await api.get("/subscription/vendor/plans");
  return res.data.data;
};

/**
 * Fetch vendor's current active or pending subscription details
 */
export const fetchCurrentVendorSubscription = async (): Promise<CurrentSubscriptionData> => {
  const res = await api.get("/subscription/vendor/current");
  return res.data.data;
};

/**
 * Purchase/select a subscription plan via wallet
 */
export const purchaseVendorSubscription = async (
  payload: PurchaseSubscriptionRequest
) => {
  const res = await api.post("/subscription/vendor/purchase", payload);
  return res.data;
};

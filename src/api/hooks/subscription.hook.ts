import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchAvailableSubscriptionPlans,
  fetchCurrentVendorSubscription,
  purchaseVendorSubscription,
} from "../../services/subscription.service";
import { PurchaseSubscriptionRequest } from "../../types/subscription.types";

/**
 * Hook to fetch active subscription plans
 */
export const useSubscriptionPlans = () => {
  return useQuery({
    queryKey: ["subscriptionPlans"],
    queryFn: fetchAvailableSubscriptionPlans,
    staleTime: 1000 * 60 * 5,
  });
};

/**
 * Hook to fetch vendor's current active or pending subscription
 */
export const useCurrentSubscription = (options?: { enabled?: boolean }) => {
  return useQuery({
    queryKey: ["currentSubscription"],
    queryFn: fetchCurrentVendorSubscription,
    staleTime: 1000 * 60 * 2,
    enabled: options?.enabled,
  });
};

/**
 * Hook to purchase or select a subscription plan
 */
export const usePurchaseSubscriptionMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PurchaseSubscriptionRequest) =>
      purchaseVendorSubscription(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["currentSubscription"] });
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
};

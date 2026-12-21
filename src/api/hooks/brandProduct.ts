import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import api from '../api';
import { ErrorMessage, SuccessMessage } from '../../utils/utils';

export interface BrandCategory {
  id: string;
  name: string;
  description?: string | null;
  modeId: string;
  isActive: boolean;
  ownerVendorId?: string | null;
  image?: { public_id?: string; url?: string } | null;
}

export interface BrandProduct {
  id: string;
  name: string;
  description?: string | null;
  marketPrice?: number | string | null;
  sellingPrice: number | string;
  vendorPrice?: number | string | null;
  weight: string;
  pieces: string;
  isActive: boolean;
  modeId: string;
  categoryId: string;
  subCategoryId?: string | null;
  images?: Array<{ id?: string; image?: { public_id?: string; url?: string } | string }>;
  category?: { id: string; name: string };
  mode?: { id: string; name: string; slug: string };
  VendorProduct?: Array<{ id: string; price: number | string; isAvailable: boolean }>;
}

export interface GetBrandProductsParams {
  page?: number;
  limit?: number;
  categoryId?: string;
  search?: string;
}

export interface BrandProductsResponse {
  products: BrandProduct[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
}

export const useBrandCategories = (options?: { enabled?: boolean }) => {
  return useQuery<BrandCategory[]>({
    queryKey: ['brand-categories'],
    queryFn: async () => {
      const { data } = await api.get('/vendor/brand-products/categories');
      return data.data ?? [];
    },
    enabled: options?.enabled ?? true,
  });
};

export const useCreateBrandCategory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const { data } = await api.post('/vendor/brand-products/categories', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['brand-categories'] });
      SuccessMessage(res?.message || 'Category created successfully');
    },
    onError: (err) => ErrorMessage(err as AxiosError | Error),
  });
};

export const useBrandProducts = (
  params: GetBrandProductsParams = {},
  options?: { enabled?: boolean }
) => {
  return useQuery<BrandProductsResponse>({
    queryKey: ['brand-products', params],
    queryFn: async () => {
      const { data } = await api.get('/vendor/brand-products', { params });
      return data.data;
    },
    enabled: options?.enabled ?? true,
  });
};

export const useCreateBrandProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const { data } = await api.post('/vendor/brand-products', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['brand-products'] });
      SuccessMessage(res?.message || 'Product created successfully');
    },
    onError: (err) => ErrorMessage(err as AxiosError | Error),
  });
};

export const useUpdateBrandProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ productId, formData }: { productId: string; formData: FormData }) => {
      const { data } = await api.put(`/vendor/brand-products/${productId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['brand-products'] });
      SuccessMessage(res?.message || 'Product updated successfully');
    },
    onError: (err) => ErrorMessage(err as AxiosError | Error),
  });
};

export const useToggleBrandProductAvailability = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      productId,
      isAvailable,
      isActive,
    }: {
      productId: string;
      isAvailable?: boolean;
      isActive?: boolean;
    }) => {
      const { data } = await api.patch(`/vendor/brand-products/${productId}/availability`, {
        ...(isAvailable !== undefined ? { isAvailable } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['brand-products'] });
    },
    onError: (err) => ErrorMessage(err as AxiosError | Error),
  });
};

export const useDeleteBrandProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (productId: string) => {
      const { data } = await api.delete(`/vendor/brand-products/${productId}`);
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['brand-products'] });
      SuccessMessage(res?.message || 'Product deactivated successfully');
    },
    onError: (err) => ErrorMessage(err as AxiosError | Error),
  });
};

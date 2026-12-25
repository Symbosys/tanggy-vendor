import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useVendorById } from '../../hooks/useVendorQueries';
import VendorInventoryScreen from './Inventory';
import BrandProductsScreen from '../brand/BrandProductsScreen';
import CatalogHubScreen from '../brand/CatalogHubScreen';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';

export default function ManageInventoryRouter(props: AppNavigation) {
  const { data: vendor, isLoading } = useVendorById();

  if (isLoading && !vendor) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: COLORS.white,
        }}
      >
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  const effectiveVendorType =
    (vendor as any)?.vendorSubscriptions?.[0]?.subscription?.vendorType ||
    vendor?.vendorType ||
    'CLOUD';

  if (effectiveVendorType === 'BRAND') {
    return <BrandProductsScreen {...props} />;
  }

  if (effectiveVendorType === 'BOTH') {
    return <CatalogHubScreen {...props} />;
  }

  return <VendorInventoryScreen />;
}

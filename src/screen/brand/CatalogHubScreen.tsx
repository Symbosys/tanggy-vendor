import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BrandProductsScreen from './BrandProductsScreen';
import VendorInventoryScreen from '../verification/Inventory';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';

type CatalogTab = 'PLATFORM' | 'BRAND';

export default function CatalogHubScreen(props: AppNavigation) {
  const [activeTab, setActiveTab] = useState<CatalogTab>('PLATFORM');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.toggleWrapper}>
        <View style={styles.segmentedControl}>
          <TouchableOpacity
            style={[
              styles.segmentButton,
              activeTab === 'PLATFORM' && styles.segmentButtonActive,
            ]}
            activeOpacity={0.85}
            onPress={() => setActiveTab('PLATFORM')}
          >
            <Text
              style={[
                styles.segmentText,
                activeTab === 'PLATFORM' && styles.segmentTextActive,
              ]}
            >
              Platform Catalog
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.segmentButton,
              activeTab === 'BRAND' && styles.segmentButtonActive,
            ]}
            activeOpacity={0.85}
            onPress={() => setActiveTab('BRAND')}
          >
            <Text
              style={[
                styles.segmentText,
                activeTab === 'BRAND' && styles.segmentTextActive,
              ]}
            >
              My Brand Menu
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.content}>
        {activeTab === 'PLATFORM' ? (
          <VendorInventoryScreen />
        ) : (
          <BrandProductsScreen {...props} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  toggleWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    padding: 4,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonActive: {
    backgroundColor: COLORS.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  segmentTextActive: {
    color: COLORS.white,
  },
  content: {
    flex: 1,
  },
});

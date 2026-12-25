import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {
  BrandProduct,
  useBrandCategories,
  useBrandProducts,
  useDeleteBrandProduct,
  useToggleBrandProductAvailability,
} from '../../api/hooks/brandProduct';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import { parseToDecimal } from '../../utils/utils';
import { useVendorById } from '../../hooks/useVendorQueries';

export default function BrandProductsScreen({ navigation }: AppNavigation) {
  const route = useRoute();
  const { data: vendor } = useVendorById();
  const currentVendorSub = (vendor as any)?.vendorSubscriptions?.[0];
  const currentPlan = currentVendorSub?.subscription;
  const planVendorType = currentPlan?.vendorType || vendor?.vendorType || 'BRAND';
  const isApproved = Boolean(vendor?.isApproved || vendor?.status === 'APPROVED');
  const isOnboarding = Boolean(vendor && !isApproved);
  const planStatus = currentVendorSub?.status || (isApproved ? 'ACTIVE' : 'PENDING');
  const showBackButton = route.name !== 'Inventory' && navigation.canGoBack();

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>(undefined);

  const { data: categories = [] } = useBrandCategories();
  const {
    data: productsData,
    isLoading,
    isRefetching,
    refetch,
  } = useBrandProducts({
    search: search.trim() || undefined,
    categoryId: selectedCategoryId,
    limit: 50,
  });

  const toggleAvailability = useToggleBrandProductAvailability();
  const deleteProduct = useDeleteBrandProduct();

  const products = productsData?.products ?? [];

  const getProductImageUrl = (product: BrandProduct): string | null => {
    const first = product.images?.[0]?.image;
    if (!first) return null;
    if (typeof first === 'string') return first;
    return first.url ?? null;
  };

  const confirmDeactivate = (product: BrandProduct) => {
    Alert.alert(
      'Deactivate Product',
      `Are you sure you want to deactivate "${product.name}"? Customers will no longer be able to order it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: () => deleteProduct.mutate(String(product.id)),
        },
      ]
    );
  };

  const renderProduct = ({ item }: { item: BrandProduct }) => {
    const imageUrl = getProductImageUrl(item);
    const vp = item.VendorProduct?.[0];
    const isAvailable = vp ? vp.isAvailable : item.isActive;
    const displayPrice = vp?.price ?? item.sellingPrice;

    return (
      <View style={styles.card}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <MaterialIcons name="fastfood" size={26} color={COLORS.muted} />
          </View>
        )}

        <View style={styles.cardBody}>
          <View style={styles.cardTopRow}>
            <Text style={styles.productName} numberOfLines={1}>
              {item.name}
            </Text>
            <Switch
              value={Boolean(isAvailable && item.isActive)}
              onValueChange={(val) =>
                toggleAvailability.mutate({
                  productId: String(item.id),
                  isAvailable: val,
                  isActive: val,
                })
              }
              trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
              thumbColor={isAvailable && item.isActive ? COLORS.primary : COLORS.muted}
            />
          </View>

          <Text style={styles.meta} numberOfLines={1}>
            {item.category?.name || 'Uncategorized'} • {item.weight} • {item.pieces}
          </Text>

          <View style={styles.cardBottomRow}>
            <Text style={styles.price}>₹{parseToDecimal(displayPrice as any).toFixed(2)}</Text>
            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => navigation.navigate('BrandProductForm', { product: item })}
              >
                <MaterialIcons name="edit" size={18} color={COLORS.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => confirmDeactivate(item)}
              >
                <MaterialIcons name="delete-outline" size={18} color={COLORS.danger} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FCF9FF" />
      <View style={styles.header}>
        <View pointerEvents="none" style={styles.headerPurpleGlow} />
        <View pointerEvents="none" style={styles.headerOrangeGlow} />
        <View style={styles.headerContent}>
          {showBackButton && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialIcons name="arrow-back" size={22} color="#32105F" />
            </TouchableOpacity>
          )}
          <View style={styles.headerTextContent}>
            <Text style={styles.headerSubtitle}>VENDOR PORTAL</Text>
            <Text style={styles.headerTitle}>
              Brand <Text style={styles.headerTitleAccent}>Menu</Text>
            </Text>
            <Text style={styles.headerDescription}>Manage your own products</Text>
          </View>
          <View style={styles.headerIconBadge}>
            <MaterialIcons name="restaurant-menu" size={26} color={COLORS.primary} />
          </View>
        </View>

        {(currentPlan || vendor?.vendorType) && (
          <View style={styles.subBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.subBannerLabel}>Selected Subscription Plan</Text>
              <Text style={styles.subBannerName} numberOfLines={1}>
                {currentPlan
                  ? `${currentPlan.name} • ${currentPlan.type}`
                  : `${planVendorType} Plan`}
              </Text>
            </View>
            <View style={styles.subBannerBadges}>
              <View
                style={[
                  styles.subTypeBadge,
                  planVendorType === 'BOTH'
                    ? { backgroundColor: '#FEF3C7' }
                    : { backgroundColor: '#E0E7FF' },
                ]}
              >
                <Text
                  style={[
                    styles.subTypeBadgeText,
                    planVendorType === 'BOTH'
                      ? { color: '#92400E' }
                      : { color: '#3730A3' },
                  ]}
                >
                  {planVendorType === 'BOTH' ? 'BOTH' : 'BRAND'}
                </Text>
              </View>
              <View
                style={[
                  styles.subStatusBadge,
                  planStatus === 'ACTIVE'
                    ? { backgroundColor: '#D1FAE5' }
                    : { backgroundColor: '#FEF3C7' },
                ]}
              >
                <Text
                  style={[
                    styles.subStatusBadgeText,
                    planStatus === 'ACTIVE'
                      ? { color: '#065F46' }
                      : { color: '#92400E' },
                  ]}
                >
                  {planStatus}
                </Text>
              </View>
            </View>
          </View>
        )}
      </View>

      <View style={styles.searchWrap}>
        <MaterialIcons name="search" size={20} color={COLORS.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search menu items..."
          placeholderTextColor={COLORS.muted}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <MaterialIcons name="close" size={18} color={COLORS.muted} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.chipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsList}>
          <TouchableOpacity
            style={[styles.chip, !selectedCategoryId && styles.chipActive]}
            onPress={() => setSelectedCategoryId(undefined)}
          >
            <Text style={[styles.chipText, !selectedCategoryId && styles.chipTextActive]}>All</Text>
          </TouchableOpacity>
          {categories.map((cat) => {
            const active = selectedCategoryId === String(cat.id);
            return (
              <TouchableOpacity
                key={String(cat.id)}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCategoryId(active ? undefined : String(cat.id))}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderProduct}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} colors={[COLORS.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.centered}>
              <MaterialIcons name="restaurant-menu" size={48} color={COLORS.muted} />
              <Text style={styles.emptyTitle}>No brand products yet</Text>
              <Text style={styles.emptySubtitle}>
                Tap the + button below to add your first menu item.
              </Text>
            </View>
          }
        />
      )}

      <TouchableOpacity
        style={[
          styles.fab,
          isOnboarding && styles.fabWithFooter,
        ]}
        onPress={() => navigation.navigate('BrandProductForm')}
      >
        <MaterialIcons name="add" size={28} color={COLORS.white} />
      </TouchableOpacity>

      {isOnboarding && (
        <View style={styles.onboardingFooter}>
          <View style={{ flex: 1 }}>
            <Text style={styles.footerCountText}>
              {products.length} {products.length === 1 ? 'product' : 'products'} added
            </Text>
            <Text style={styles.footerHintText}>
              {products.length > 0
                ? 'Ready to proceed to Bank Account'
                : 'Add at least 1 product to continue'}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.continueBtn,
              products.length === 0 && styles.continueBtnDisabled,
            ]}
            disabled={products.length === 0}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('BankAccount')}
          >
            <Text style={styles.continueBtnText}>Continue</Text>
            <MaterialIcons name="arrow-forward" size={18} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    position: 'relative',
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 18,
    backgroundColor: '#FCF9FF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0E6FF',
    marginBottom: 12,
  },
  headerPurpleGlow: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    top: -112,
    right: 42,
    backgroundColor: 'rgba(113, 45, 190, 0.10)',
  },
  headerOrangeGlow: {
    position: 'absolute',
    width: 145,
    height: 145,
    borderRadius: 73,
    top: -68,
    right: -76,
    backgroundColor: 'rgba(255, 111, 24, 0.10)',
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headerTextContent: {
    flex: 1,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F0E6FF',
    shadowColor: '#3B126E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#5B16B8',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  headerTitle: {
    fontSize: 27,
    color: '#32105F',
    fontWeight: '800',
    marginTop: 4,
    letterSpacing: -0.5,
  },
  headerTitleAccent: {
    color: '#6A20C8',
  },
  headerDescription: {
    fontSize: 13,
    color: '#77718A',
    marginTop: 4,
    lineHeight: 19,
  },
  headerIconBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F0E6FF',
    shadowColor: '#3B126E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.textPrimary },
  chipsWrap: { marginBottom: 8 },
  chipsList: { paddingHorizontal: 16, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 13, color: COLORS.textSecondary, fontWeight: '500' },
  chipTextActive: { color: COLORS.white },
  listContent: { paddingHorizontal: 16, paddingBottom: 110, gap: 10 },
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: COLORS.secondary },
  thumbPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  cardBody: { flex: 1, justifyContent: 'space-between' },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  productName: { flex: 1, fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  price: { fontSize: 15, fontWeight: '700', color: COLORS.primary },
  actions: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary, marginTop: 12 },
  emptySubtitle: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', marginTop: 4 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 92,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  subBanner: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  subBannerLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#6D28D9',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  subBannerName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 1,
  },
  subBannerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subTypeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  subStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subStatusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fabWithFooter: {
    bottom: 96,
  },
  onboardingFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  footerCountText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  footerHintText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
  },
  continueBtnDisabled: {
    backgroundColor: '#D1D5DB',
  },
  continueBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
});

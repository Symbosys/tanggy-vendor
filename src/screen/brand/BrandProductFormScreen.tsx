import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import RNFS from 'react-native-fs';
import { Asset, launchImageLibrary } from 'react-native-image-picker';
import ImageResizer from 'react-native-image-resizer';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {
  BrandCategory,
  BrandProduct,
  useBrandCategories,
  useCreateBrandProduct,
  useUpdateBrandProduct,
} from '../../api/hooks/brandProduct';
import { useGetVendorModes } from '../../hooks/useMode';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import { parseToDecimal } from '../../utils/utils';

const MAX_IMAGE_SIZE_BYTES = 500 * 1024; // 500 KB

interface PickedImage {
  uri: string;
  type: string;
  fileName: string;
  sizeBytes?: number;
}

async function getFileSizeBytes(uri: string, fallbackSize?: number): Promise<number> {
  if (typeof fallbackSize === 'number' && fallbackSize > 0) {
    return fallbackSize;
  }
  try {
    const cleanPath = uri.startsWith('file://') ? uri.replace('file://', '') : uri;
    const stat = await RNFS.stat(cleanPath);
    return Number(stat.size) || 0;
  } catch {
    return 0;
  }
}

async function compressImageTo500KB(asset: Asset): Promise<PickedImage | null> {
  if (!asset.uri) return null;

  const fileName = (asset.fileName || `product-${Date.now()}.jpg`).replace(
    /\.(png|webp|heic|heif)$/i,
    '.jpg'
  );

  // If already under 500 KB, return as-is
  const originalSize = await getFileSizeBytes(asset.uri, asset.fileSize);
  if (originalSize > 0 && originalSize <= MAX_IMAGE_SIZE_BYTES) {
    return {
      uri: asset.uri,
      type: asset.type || 'image/jpeg',
      fileName: asset.fileName || fileName,
      sizeBytes: originalSize,
    };
  }

  // Step down dimensions and quality until <= 500 KB
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1600, quality: 82 },
    { maxDim: 1400, quality: 72 },
    { maxDim: 1200, quality: 62 },
    { maxDim: 1024, quality: 52 },
    { maxDim: 900, quality: 42 },
    { maxDim: 768, quality: 32 },
  ];

  let lastResult: { uri: string; name: string; size: number } | null = null;

  for (const step of attempts) {
    const resized = await ImageResizer.createResizedImage(
      asset.uri,
      step.maxDim,
      step.maxDim,
      'JPEG',
      step.quality,
      0,
      undefined,
      false,
      { mode: 'contain', onlyScaleDown: true }
    );
    const size = await getFileSizeBytes(resized.uri, resized.size);
    lastResult = { uri: resized.uri, name: resized.name || fileName, size };
    if (size > 0 && size <= MAX_IMAGE_SIZE_BYTES) {
      return {
        uri: resized.uri,
        type: 'image/jpeg',
        fileName: resized.name || fileName,
        sizeBytes: size,
      };
    }
  }

  if (lastResult) {
    return {
      uri: lastResult.uri,
      type: 'image/jpeg',
      fileName: lastResult.name || fileName,
      sizeBytes: lastResult.size,
    };
  }

  return null;
}

export default function BrandProductFormScreen({ navigation, route }: AppNavigation) {
  const existingProduct: BrandProduct | undefined = route?.params?.product;
  const isEditing = Boolean(existingProduct);

  const { data: modesRes } = useGetVendorModes();
  const modes = (modesRes as any)?.data ?? [];
  const { data: categories = [] } = useBrandCategories();

  const createProduct = useCreateBrandProduct();
  const updateProduct = useUpdateBrandProduct();

  const vp = existingProduct?.VendorProduct?.[0];

  const [name, setName] = useState(existingProduct?.name ?? '');
  const [description, setDescription] = useState(existingProduct?.description ?? '');
  const [sellingPrice, setSellingPrice] = useState(
    existingProduct ? String(parseToDecimal((vp?.price ?? existingProduct.sellingPrice) as any) || '') : ''
  );
  const [marketPrice, setMarketPrice] = useState(
    existingProduct?.marketPrice != null ? String(parseToDecimal(existingProduct.marketPrice as any) || '') : ''
  );
  const [vendorPrice, setVendorPrice] = useState(
    existingProduct?.vendorPrice != null ? String(parseToDecimal(existingProduct.vendorPrice as any) || '') : ''
  );
  const [weight, setWeight] = useState(existingProduct?.weight ?? '1 unit');
  const [pieces, setPieces] = useState(existingProduct?.pieces ?? '1 pc');
  const [modeId, setModeId] = useState(
    existingProduct?.modeId ? String(existingProduct.modeId) : ''
  );
  const [categoryId, setCategoryId] = useState<string>(
    existingProduct?.categoryId ? String(existingProduct.categoryId) : ''
  );
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');

  const [isActive, setIsActive] = useState(existingProduct?.isActive ?? true);
  const [isAvailable, setIsAvailable] = useState(vp ? vp.isAvailable : true);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidShow' : 'keyboardWillShow',
      (e) => setKeyboardHeight(e.endCoordinates?.height ?? 0)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidHide' : 'keyboardWillHide',
      () => setKeyboardHeight(0)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const selectedModeId = modeId || (modes[0]?.id ? String(modes[0].id) : '');

  const modeCategories = useMemo(() => {
    if (!selectedModeId) return categories;
    return categories.filter((c) => String(c.modeId) === selectedModeId);
  }, [categories, selectedModeId]);

  const primaryCategoryId =
    categoryId && modeCategories.some((c) => String(c.id) === categoryId)
      ? categoryId
      : modeCategories[0]?.id
        ? String(modeCategories[0].id)
        : '';

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return modeCategories;
    return modeCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [modeCategories, categorySearch]);

  const selectedCategory = useMemo(
    () => modeCategories.find((c) => String(c.id) === categoryId) ?? null,
    [modeCategories, categoryId]
  );

  const handleSelectMode = (nextModeId: string) => {
    setModeId(nextModeId);
    setCategoryId((prev) => {
      if (!prev) return '';
      const stillValid = categories.some(
        (c) => String(c.id) === prev && String(c.modeId) === nextModeId
      );
      return stillValid ? prev : '';
    });
    setCategorySearch('');
  };

  const handleSelectCategory = (catId: string) => {
    setCategoryId(catId);
    setCategoryModalVisible(false);
    setCategorySearch('');
  };

  const isSubmitting = createProduct.isPending || updateProduct.isPending;

  const handlePickImages = async () => {
    const remaining = 5 - images.length;
    if (remaining <= 0 || isCompressing) return;

    const result = await launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: remaining,
    });

    const assets = (result.assets ?? []).filter((a) => Boolean(a.uri));
    if (assets.length === 0) return;

    setIsCompressing(true);
    try {
      const compressedList: PickedImage[] = [];
      for (const asset of assets) {
        const compressed = await compressImageTo500KB(asset);
        if (compressed) {
          compressedList.push(compressed);
        }
      }
      if (compressedList.length > 0) {
        setImages((prev) => [...prev, ...compressedList].slice(0, 5));
      }
    } catch {
      Alert.alert('Image Error', 'Could not process one or more selected images.');
    } finally {
      setIsCompressing(false);
    }
  };

  const canSubmit =
    name.trim().length > 0 &&
    Number(sellingPrice) > 0 &&
    Boolean(selectedModeId) &&
    Boolean(primaryCategoryId) &&
    !isSubmitting &&
    !isCompressing;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    const formData = new FormData();
    formData.append('name', name.trim());
    if (description.trim()) formData.append('description', description.trim());
    formData.append('sellingPrice', String(Number(sellingPrice)));
    if (marketPrice.trim()) formData.append('marketPrice', String(Number(marketPrice)));
    if (vendorPrice.trim()) formData.append('vendorPrice', String(Number(vendorPrice)));
    formData.append('weight', weight.trim() || '1 unit');
    formData.append('pieces', pieces.trim() || '1 pc');
    formData.append('modeId', selectedModeId);
    // Backend Product model stores a single categoryId (primary selected category)
    formData.append('categoryId', primaryCategoryId);
    formData.append('isActive', String(isActive));
    formData.append('isAvailable', String(isAvailable));

    images.forEach((img, idx) => {
      formData.append('images', {
        uri: img.uri,
        type: img.type || 'image/jpeg',
        name: img.fileName || `product-${Date.now()}-${idx}.jpg`,
      } as any);
    });

    if (isEditing && existingProduct) {
      await updateProduct.mutateAsync({
        productId: String(existingProduct.id),
        formData,
      });
    } else {
      await createProduct.mutateAsync(formData);
    }
    navigation.goBack();
  };

  const renderCategoryItem = ({ item }: { item: BrandCategory }) => {
    const id = String(item.id);
    const isSelected = categoryId === id;

    return (
      <TouchableOpacity
        style={[styles.modalItem, isSelected && styles.modalItemSelected]}
        onPress={() => handleSelectCategory(id)}
        activeOpacity={0.7}
      >
        <MaterialIcons
          name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'}
          size={22}
          color={isSelected ? COLORS.primary : COLORS.muted}
        />
        <Text
          style={[
            styles.modalItemText,
            isSelected && styles.modalItemTextSelected,
          ]}
          numberOfLines={1}
        >
          {item.name}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {isEditing ? 'Edit Brand Product' : 'Add Brand Product'}
        </Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.form,
            { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 48 : 48 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
        <Text style={styles.label}>Product Name *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Margherita Pizza (Medium)"
          placeholderTextColor={COLORS.muted}
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="Ingredients, size, or notes..."
          placeholderTextColor={COLORS.muted}
          value={description}
          onChangeText={setDescription}
          multiline
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <Text style={styles.label}>Selling Price (₹) *</Text>
            <TextInput
              style={styles.input}
              placeholder="299"
              placeholderTextColor={COLORS.muted}
              keyboardType="decimal-pad"
              value={sellingPrice}
              onChangeText={setSellingPrice}
            />
          </View>
          <View style={styles.half}>
            <Text style={styles.label}>Market Price (₹)</Text>
            <TextInput
              style={styles.input}
              placeholder="349"
              placeholderTextColor={COLORS.muted}
              keyboardType="decimal-pad"
              value={marketPrice}
              onChangeText={setMarketPrice}
            />
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.half}>
            <Text style={styles.label}>Weight *</Text>
            <TextInput
              style={styles.input}
              placeholder="1 unit"
              placeholderTextColor={COLORS.muted}
              value={weight}
              onChangeText={setWeight}
            />
          </View>
          <View style={styles.half}>
            <Text style={styles.label}>Pieces *</Text>
            <TextInput
              style={styles.input}
              placeholder="1 pc"
              placeholderTextColor={COLORS.muted}
              value={pieces}
              onChangeText={setPieces}
            />
          </View>
        </View>

        <Text style={styles.label}>Vendor Price (₹, optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="Defaults to selling price"
          placeholderTextColor={COLORS.muted}
          keyboardType="decimal-pad"
          value={vendorPrice}
          onChangeText={setVendorPrice}
        />

        <Text style={styles.label}>Mode *</Text>
        <View style={styles.chipsRow}>
          {modes.map((m: any) => {
            const active = String(m.id) === selectedModeId;
            return (
              <TouchableOpacity
                key={String(m.id)}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => handleSelectMode(String(m.id))}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {m.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Category *</Text>
        <TouchableOpacity
          style={styles.dropdownTrigger}
          onPress={() => setCategoryModalVisible(true)}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.dropdownTriggerText,
              !selectedCategory && { color: COLORS.muted },
            ]}
            numberOfLines={1}
          >
            {selectedCategory ? selectedCategory.name : 'Select category...'}
          </Text>
          <MaterialIcons name="keyboard-arrow-down" size={22} color={COLORS.textSecondary} />
        </TouchableOpacity>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Available for ordering</Text>
          <Switch
            value={isAvailable}
            onValueChange={setIsAvailable}
            trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
            thumbColor={isAvailable ? COLORS.primary : COLORS.muted}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Active on menu</Text>
          <Switch
            value={isActive}
            onValueChange={setIsActive}
            trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
            thumbColor={isActive ? COLORS.primary : COLORS.muted}
          />
        </View>

        <View style={styles.imagesHeader}>
          <Text style={styles.label}>Product Images (up to 5)</Text>
          <Text style={styles.compressHint}>Auto-compressed ≤ 500 KB</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.imagesRow}
        >
          {images.map((img, idx) => (
            <View key={`${img.uri}-${idx}`} style={styles.imageItem}>
              <Image source={{ uri: img.uri }} style={styles.previewImg} />
              {typeof img.sizeBytes === 'number' && img.sizeBytes > 0 && (
                <View style={styles.sizeBadge}>
                  <Text style={styles.sizeBadgeText}>
                    {Math.round(img.sizeBytes / 1024)}KB
                  </Text>
                </View>
              )}
              <TouchableOpacity
                style={styles.removeImgBtn}
                onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
              >
                <MaterialIcons name="close" size={14} color={COLORS.white} />
              </TouchableOpacity>
            </View>
          ))}
          {images.length < 5 && (
            <TouchableOpacity
              style={styles.addImgBtn}
              onPress={handlePickImages}
              disabled={isCompressing}
            >
              {isCompressing ? (
                <>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.addImgText}>Compressing</Text>
                </>
              ) : (
                <>
                  <MaterialIcons name="add-a-photo" size={24} color={COLORS.primary} />
                  <Text style={styles.addImgText}>Add</Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </ScrollView>

        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={!canSubmit}
        >
          {isSubmitting ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.submitText}>
              {isEditing ? 'Save Changes' : 'Create Product'}
            </Text>
          )}
        </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Searchable Multi-Select Category Dropdown Modal */}
      <Modal
        visible={categoryModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Category</Text>
              <TouchableOpacity
                onPress={() => setCategoryModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialIcons name="close" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalSearchWrap}>
              <MaterialIcons name="search" size={20} color={COLORS.muted} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder="Search category..."
                placeholderTextColor={COLORS.muted}
                value={categorySearch}
                onChangeText={setCategorySearch}
                autoCorrect={false}
              />
              {categorySearch.length > 0 && (
                <TouchableOpacity onPress={() => setCategorySearch('')}>
                  <MaterialIcons name="close" size={18} color={COLORS.muted} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filteredCategories}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderCategoryItem}
              style={styles.modalList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={styles.modalEmpty}>
                  <Text style={styles.modalEmptyText}>No categories found</Text>
                </View>
              }
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.modalClearBtn}
                onPress={() => {
                  setCategoryId('');
                  setCategorySearch('');
                }}
              >
                <Text style={styles.modalClearText}>Clear</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalDoneBtn}
                onPress={() => setCategoryModalVisible(false)}
              >
                <Text style={styles.modalDoneText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: COLORS.textPrimary },
  form: { padding: 16, paddingBottom: 40 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
  },
  dropdownTriggerText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginRight: 8,
  },
  selectedPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  selectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  selectedPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    maxWidth: 160,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  switchLabel: { fontSize: 14, fontWeight: '500', color: COLORS.textPrimary },
  imagesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  compressHint: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  imagesRow: { gap: 10, paddingVertical: 6 },
  imageItem: { position: 'relative' },
  previewImg: { width: 80, height: 80, borderRadius: 10 },
  sizeBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sizeBadgeText: { color: COLORS.white, fontSize: 9, fontWeight: '700' },
  removeImgBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.danger,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addImgBtn: {
    width: 80,
    height: 80,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: COLORS.secondary,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  addImgText: { fontSize: 11, color: COLORS.primary, fontWeight: '600' },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: { color: COLORS.white, fontSize: 15, fontWeight: '700' },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 22,
    maxHeight: '75%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
    marginBottom: 10,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  modalList: {
    flexGrow: 0,
    maxHeight: 320,
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 10,
  },
  modalItemSelected: {
    backgroundColor: COLORS.primaryLight,
  },
  modalItemText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  modalItemTextSelected: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  modalEmpty: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  modalEmptyText: {
    fontSize: 13,
    color: COLORS.muted,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  modalClearBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  modalClearText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalDoneBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  modalDoneText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.white,
  },
});

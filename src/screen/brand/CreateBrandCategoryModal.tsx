import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import { useCreateBrandCategory } from '../../api/hooks/brandProduct';
import { useGetVendorModes } from '../../hooks/useMode';
import { COLORS } from '../../theme/color';

interface CreateBrandCategoryModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function CreateBrandCategoryModal({
  visible,
  onClose,
}: CreateBrandCategoryModalProps) {
  const { data: modesRes } = useGetVendorModes();
  const modes = (modesRes as any)?.data ?? [];
  const createCategory = useCreateBrandCategory();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [modeId, setModeId] = useState<string>('');
  const [image, setImage] = useState<{ uri: string; type?: string; fileName?: string } | null>(null);

  const selectedModeId = modeId || (modes[0]?.id ? String(modes[0].id) : '');

  const handlePickImage = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
    const asset = result.assets?.[0];
    if (asset?.uri) {
      setImage({
        uri: asset.uri,
        type: asset.type || 'image/jpeg',
        fileName: asset.fileName || `category-${Date.now()}.jpg`,
      });
    }
  };

  const resetAndClose = () => {
    setName('');
    setDescription('');
    setModeId('');
    setImage(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!name.trim() || !selectedModeId) return;
    const formData = new FormData();
    formData.append('name', name.trim());
    if (description.trim()) formData.append('description', description.trim());
    formData.append('modeId', selectedModeId);
    formData.append('isActive', 'true');
    if (image) {
      formData.append('image', {
        uri: image.uri,
        type: image.type || 'image/jpeg',
        name: image.fileName || `category-${Date.now()}.jpg`,
      } as any);
    }

    await createCategory.mutateAsync(formData);
    resetAndClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={resetAndClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>New Brand Category</Text>
            <TouchableOpacity onPress={resetAndClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialIcons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Category Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Signature Pizzas"
              placeholderTextColor={COLORS.muted}
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Optional description"
              placeholderTextColor={COLORS.muted}
              value={description}
              onChangeText={setDescription}
              multiline
            />

            <Text style={styles.label}>Mode *</Text>
            <View style={styles.chipsRow}>
              {modes.map((m: any) => {
                const active = String(m.id) === selectedModeId;
                return (
                  <TouchableOpacity
                    key={String(m.id)}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setModeId(String(m.id))}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{m.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Category Image</Text>
            <TouchableOpacity style={styles.imagePicker} onPress={handlePickImage}>
              {image ? (
                <Image source={{ uri: image.uri }} style={styles.previewImage} />
              ) : (
                <View style={styles.imagePlaceholder}>
                  <MaterialIcons name="add-photo-alternate" size={28} color={COLORS.primary} />
                  <Text style={styles.imagePlaceholderText}>Tap to choose image</Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                (!name.trim() || !selectedModeId || createCategory.isPending) && styles.submitBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={!name.trim() || !selectedModeId || createCategory.isPending}
            >
              {createCategory.isPending ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.submitText}>Create Category</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.textPrimary },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.textPrimary, marginTop: 12, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
  },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 13, color: COLORS.textSecondary, fontWeight: '500' },
  chipTextActive: { color: COLORS.white },
  imagePicker: {
    height: 110,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: COLORS.secondary,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagePlaceholder: { alignItems: 'center', gap: 4 },
  imagePlaceholderText: { color: COLORS.primary, fontSize: 13, fontWeight: '500' },
  previewImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 8,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: { color: COLORS.white, fontSize: 15, fontWeight: '700' },
});

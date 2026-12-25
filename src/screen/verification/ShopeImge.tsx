import { NavigationProp, useIsFocused } from '@react-navigation/native';
import React, { useEffect, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  PermissionsAndroid,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { launchCamera, launchImageLibrary, Asset } from 'react-native-image-picker';
import RNFS from 'react-native-fs';
import ImageResizer from 'react-native-image-resizer';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import {
  useUpdateVendorMutation,
  useVendorById,
} from '../../hooks/useVendorQueries';
import { COLORS } from '../../theme/color';
import { RootStackParamList } from '../../types/types';
import api from '../../api/api';

const shopImageVideo = require('../../assets/video/image.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const VIDEO_HEIGHT = Math.round((SCREEN_WIDTH - 72) * 0.58);

interface ShopImageUploadScreenProps {
  navigation: NavigationProp<RootStackParamList>;
}

const MAX_CATALOG_IMAGES = 5;
const MAX_CATALOG_IMAGE_BYTES = 500 * 1024; // 500 KB

interface CatalogImageItem {
  uri: string;
  public_id?: string;
  isExisting?: boolean;
  type?: string;
  fileName?: string;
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

async function compressCatalogImageTo500KB(asset: Asset): Promise<CatalogImageItem | null> {
  if (!asset.uri) return null;

  const fileName = (asset.fileName || `catalog-${Date.now()}.jpg`).replace(
    /\.(png|webp|heic|heif)$/i,
    '.jpg',
  );

  const originalSize = await getFileSizeBytes(asset.uri, asset.fileSize);
  if (originalSize > 0 && originalSize <= MAX_CATALOG_IMAGE_BYTES) {
    return {
      uri: asset.uri,
      isExisting: false,
      type: asset.type || 'image/jpeg',
      fileName: asset.fileName || fileName,
      sizeBytes: originalSize,
    };
  }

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
      { mode: 'contain', onlyScaleDown: true },
    );
    const size = await getFileSizeBytes(resized.uri, resized.size);
    lastResult = { uri: resized.uri, name: resized.name || fileName, size };
    if (size > 0 && size <= MAX_CATALOG_IMAGE_BYTES) {
      return {
        uri: resized.uri,
        isExisting: false,
        type: 'image/jpeg',
        fileName: resized.name || fileName,
        sizeBytes: size,
      };
    }
  }

  if (lastResult) {
    return {
      uri: lastResult.uri,
      isExisting: false,
      type: 'image/jpeg',
      fileName: lastResult.name || fileName,
      sizeBytes: lastResult.size,
    };
  }
  return null;
}

const ShopImageUploadScreen: React.FC<ShopImageUploadScreenProps> = ({
  navigation,
}) => {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [catalogImages, setCatalogImages] = useState<CatalogImageItem[]>([]);
  const [catalogChanged, setCatalogChanged] = useState<boolean>(false);
  const [compressingCatalog, setCompressingCatalog] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);

  // Video State for Shop Photo Guide
  const isFocused = useIsFocused();
  const videoRef = useRef<VideoRef>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoBuffering, setIsVideoBuffering] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(10);

  const formatTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${
      remSecs < 10 ? '0' : ''
    }${remSecs}`;
  };

  const formatDisplayTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  const { vendorId, token } = useAuth();
  const { data: vendor, refetch: refetchVendor } = useVendorById();
  const { mutateAsync } = useUpdateVendorMutation(vendorId!);

  const effectiveVendorType =
    (vendor as any)?.vendorSubscriptions?.[0]?.subscription?.vendorType ||
    vendor?.vendorType ||
    'CLOUD';
  const isBrandOrBoth =
    effectiveVendorType === 'BRAND' || effectiveVendorType === 'BOTH';

  useEffect(() => {
    if (vendor?.images?.url) {
      setImageUri(vendor.images.url);
    }
    const existingCatalog = (vendor as any)?.catalogImages;
    if (Array.isArray(existingCatalog)) {
      setCatalogImages(
        existingCatalog
          .filter((img: any) => img && typeof img.url === 'string')
          .slice(0, MAX_CATALOG_IMAGES)
          .map((img: any) => ({
            uri: img.url,
            public_id: img.public_id,
            isExisting: true,
          })),
      );
      setCatalogChanged(false);
    }
  }, [vendor]);

  const isImageFromApi = vendor?.images?.url === imageUri;
  const hasNewCatalogImages = catalogImages.some(img => !img.isExisting);
  const isButtonDisabled =
    uploading ||
    compressingCatalog ||
    !imageUri ||
    (isBrandOrBoth && catalogImages.length === 0);

  const handleAddCatalogFromGallery = async () => {
    const remaining = MAX_CATALOG_IMAGES - catalogImages.length;
    if (remaining <= 0) {
      ToastAndroid.show(
        `Maximum ${MAX_CATALOG_IMAGES} catalog images allowed`,
        ToastAndroid.SHORT,
      );
      return;
    }

    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: remaining,
        quality: 0.9,
      });

      if (result.didCancel || !result.assets?.length) return;
      if (result.errorCode) {
        ToastAndroid.show(
          result.errorMessage || 'Error selecting catalog images',
          ToastAndroid.SHORT,
        );
        return;
      }

      setCompressingCatalog(true);
      const compressedList: CatalogImageItem[] = [];
      for (const asset of result.assets.slice(0, remaining)) {
        const compressed = await compressCatalogImageTo500KB(asset);
        if (compressed) compressedList.push(compressed);
      }

      if (compressedList.length > 0) {
        setCatalogImages(prev =>
          [...prev, ...compressedList].slice(0, MAX_CATALOG_IMAGES),
        );
        setCatalogChanged(true);
        ToastAndroid.show(
          `${compressedList.length} catalog image(s) added`,
          ToastAndroid.SHORT,
        );
      }
    } catch (error) {
      console.error(error);
      ToastAndroid.show('Failed to process image(s)', ToastAndroid.SHORT);
    } finally {
      setCompressingCatalog(false);
    }
  };

  const handleAddCatalogFromCamera = async () => {
    const remaining = MAX_CATALOG_IMAGES - catalogImages.length;
    if (remaining <= 0) {
      ToastAndroid.show(
        `Maximum ${MAX_CATALOG_IMAGES} catalog images allowed`,
        ToastAndroid.SHORT,
      );
      return;
    }

    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission',
          message:
            'Tanggy App needs access to your camera to take catalog photos.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        },
      );

      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        ToastAndroid.show('Camera permission denied', ToastAndroid.SHORT);
        return;
      }

      const result = await launchCamera({
        mediaType: 'photo',
        quality: 0.9,
        includeBase64: false,
      });

      if (result.didCancel || !result.assets?.[0]) return;
      if (result.errorCode) {
        ToastAndroid.show(
          result.errorMessage || 'Error capturing image',
          ToastAndroid.SHORT,
        );
        return;
      }

      setCompressingCatalog(true);
      const compressed = await compressCatalogImageTo500KB(result.assets[0]);
      if (compressed) {
        setCatalogImages(prev =>
          [...prev, compressed].slice(0, MAX_CATALOG_IMAGES),
        );
        setCatalogChanged(true);
      }
    } catch (error) {
      console.error(error);
      ToastAndroid.show('Failed to process photo', ToastAndroid.SHORT);
    } finally {
      setCompressingCatalog(false);
    }
  };

  const handleRemoveCatalogImage = (index: number) => {
    setCatalogImages(prev => prev.filter((_, idx) => idx !== index));
    setCatalogChanged(true);
  };

  const handleSelectImage = async () => {
    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission',
          message:
            'Tanggy App needs access to your camera to take a photo of your shop.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        },
      );

      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        ToastAndroid.show('Camera permission denied', ToastAndroid.SHORT);
        return;
      }

      const result = await launchCamera({
        mediaType: 'photo',
        quality: 0.7,
        maxWidth: 1280,
        maxHeight: 1280,
        includeBase64: false,
      });

      if (result.didCancel) {
        ToastAndroid.show('Cancelled', ToastAndroid.SHORT);
      } else if (result.errorCode) {
        ToastAndroid.show(
          result.errorMessage || 'Error selecting image',
          ToastAndroid.SHORT,
        );
      } else if (result.assets && result.assets[0]) {
        const asset = result.assets[0];
        if (asset.uri) {
          setImageUri(asset.uri);
        }
      }
    } catch (error) {
      console.error(error);
    }
  };

  const handleUpload = async () => {
    if (!imageUri) {
      ToastAndroid.show('Please select an image first', ToastAndroid.SHORT);
      return;
    }

    if (isBrandOrBoth && catalogImages.length === 0) {
      ToastAndroid.show(
        'Please add at least 1 catalog image to continue',
        ToastAndroid.SHORT,
      );
      return;
    }

    if (isImageFromApi && (!isBrandOrBoth || (!catalogChanged && !hasNewCatalogImages))) {
      if (vendor?.status === 'APPROVED') {
        navigation.goBack();
      } else {
        navigation.navigate('ProductSelection');
      }
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      if (!isImageFromApi) {
        formData.append('image', {
          uri: imageUri,
          type: 'image/jpeg',
          name: 'shop-image.jpg',
        } as any);
      }

      if (isBrandOrBoth && (catalogChanged || hasNewCatalogImages)) {
        const keptExisting = catalogImages
          .filter(img => img.isExisting)
          .map(img => ({ public_id: img.public_id || '', url: img.uri }));
        formData.append('existingCatalogImages', JSON.stringify(keptExisting));

        catalogImages
          .filter(img => !img.isExisting)
          .forEach((img, idx) => {
            formData.append('catalogImages', {
              uri: img.uri,
              type: img.type || 'image/jpeg',
              name: img.fileName || `catalog-${Date.now()}-${idx}.jpg`,
            } as any);
          });
      }

      if (vendor?.status !== 'APPROVED') {
        formData.append('status', 'PRODUCT_SELECTION_NOT_DONE');
      }

      // Use fetch to avoid Axios network errors with FormData
      const baseURL =
        api.defaults.baseURL || 'http://192.168.31.40:4000/api/v1/tanggy';
      const response = await fetch(`${baseURL}/vendor/${vendorId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          // Content-Type must be omitted so the browser/engine sets it with boundary
        },
        body: formData,
      });

      const responseText = await response.text();
      let result;
      try {
        result = JSON.parse(responseText);
      } catch (err) {
        console.error('Non-JSON API response:', responseText);
        throw new Error(
          'Server returned an invalid response. Check console for details.',
        );
      }

      if (!response.ok) {
        throw new Error(result.message || 'Upload failed');
      }

      refetchVendor();

      ToastAndroid.show('Shop image updated!', ToastAndroid.SHORT);
      if (vendor?.status === 'APPROVED') {
        navigation.goBack();
      } else {
        navigation.navigate('ProductSelection');
      }
    } catch (error: any) {
      console.error(error);
      ToastAndroid.show(error.message || 'Upload failed', ToastAndroid.LONG);
    } finally {
      setUploading(false);
    }
  };

  // Icons for guidelines (using remote icons to match the style without local assets)
  const ICONS = {
    sun: 'https://cdn-icons-png.flaticon.com/512/869/869869.png',
    camera: 'https://cdn-icons-png.flaticon.com/512/685/685655.png',
    store: 'https://cdn-icons-png.flaticon.com/512/869/869636.png',
    upload: 'https://cdn-icons-png.flaticon.com/512/1040/1040241.png',
  };

  return (
    <View style={styles.safeArea}>
      {/* --- Header --- */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (vendor?.status === 'APPROVED' && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('ShopDetails');
            }
          }}
          style={styles.backButton}
        >
          {/* Simple Arrow Icon representation */}
          <Image
            source={{
              uri: 'https://cdn-icons-png.flaticon.com/512/271/271220.png',
            }}
            style={styles.backIcon}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {imageUri ? 'Shop Image' : 'Shop Setup'}
        </Text>
        <View style={{ width: 24 }} />
        {/* Spacer for alignment */}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* --- Shop Photo Guide Video Card --- */}
        <View style={styles.guideCard}>
          <View style={styles.guideHeaderRow}>
            <View style={styles.guideHeaderLeft}>
              <View style={styles.guideIconWrapper}>
                <Icon name="smart-display" size={26} color="#7C3AED" />
              </View>
              <View style={styles.guideHeaderTextContainer}>
                <Text style={styles.guideTitle}>Shop Photo Guide</Text>
                <Text style={styles.guideSubtitle}>
                  Watch this short video to learn how to capture your shop
                  photo.
                </Text>
              </View>
            </View>

            <View style={styles.durationBadge}>
              <Icon name="access-time" size={13} color="#7C3AED" />
              <Text style={styles.durationText}>
                {formatTime(duration || 10)}
              </Text>
            </View>
          </View>

          {/* Video Container (Compact Height with Full Video Height Display) */}
          <View style={styles.videoCard}>
            <Image
              source={videoStudioBg}
              style={styles.videoBgImage}
              resizeMode="cover"
              blurRadius={2}
            />
            <View style={styles.videoBgTint} pointerEvents="none" />
            <View style={styles.videoFrameWrapper}>
              <Video
                ref={videoRef}
                source={shopImageVideo}
                style={styles.videoPlayer}
                shutterColor="transparent"
                viewType={ViewType.TEXTURE}
                resizeMode={ResizeMode.COVER}
                repeat={true}
                paused={isPaused || !isFocused}
                muted={isMuted}
                onLoad={({ duration: d }) => {
                  setIsVideoBuffering(false);
                  if (d && d > 0) setDuration(d);
                }}
                onReadyForDisplay={() => setIsVideoBuffering(false)}
                onProgress={({ currentTime: t }) => {
                  setCurrentTime(t);
                  if (t > 0) setIsVideoBuffering(false);
                }}
                onBuffer={({ isBuffering }) => setIsVideoBuffering(isBuffering)}
                onError={err => {
                  setIsVideoBuffering(false);
                  console.log('image.mp4 playback error:', err);
                }}
              />
              <LinearGradient
                colors={[
                  'rgba(38, 29, 68, 0.92)',
                  'rgba(38, 29, 68, 0.35)',
                  'rgba(38, 29, 68, 0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.videoEdgeFeatherLeft}
                pointerEvents="none"
              />
              <LinearGradient
                colors={[
                  'rgba(38, 29, 68, 0)',
                  'rgba(38, 29, 68, 0.35)',
                  'rgba(38, 29, 68, 0.92)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.videoEdgeFeatherRight}
                pointerEvents="none"
              />
            </View>

            {/* Touch Overlay for Play / Pause */}
            <TouchableOpacity
              style={styles.videoTouchOverlay}
              activeOpacity={1}
              onPress={() => setIsPaused(prev => !prev)}
            >
              {isPaused && (
                <View style={styles.playButtonCircle}>
                  <Icon
                    name="play-arrow"
                    size={30}
                    color="#FFFFFF"
                    style={{ marginLeft: 3 }}
                  />
                </View>
              )}
            </TouchableOpacity>

            {/* Bottom Video Controls Overlay */}
            <View style={styles.videoBottomControls}>
              <Text style={styles.videoTimeText}>
                {formatDisplayTime(currentTime)} / {formatTime(duration || 10)}
              </Text>

              <View style={styles.scrubTrack}>
                <View
                  style={[
                    styles.scrubFilled,
                    {
                      width: `${
                        duration > 0
                          ? Math.min(
                              100,
                              Math.max(0, (currentTime / duration) * 100),
                            )
                          : 0
                      }%`,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.scrubThumb,
                    {
                      left: `${
                        duration > 0
                          ? Math.min(
                              94,
                              Math.max(0, (currentTime / duration) * 100),
                            )
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>

              {/* Volume Button */}
              <TouchableOpacity
                onPress={() => setIsMuted(prev => !prev)}
                style={styles.controlIconBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Icon
                  name={isMuted ? 'volume-off' : 'volume-up'}
                  size={16}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            </View>

            {/* Buffering Indicator */}
            {isVideoBuffering && (
              <View style={styles.bufferingOverlay}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            )}
          </View>
        </View>

        {/* --- Main Titles --- */}
        <Text style={styles.mainTitle}>
          {imageUri ? "Upload Your Shop's\nMain Photo" : 'Showcase Your Shop'}
        </Text>
        <Text style={styles.subTitle}>
          {imageUri
            ? 'Use a high-quality photo of your storefront or a signature dish.'
            : 'Upload a photo that represents your business.'}
        </Text>

        {/* --- Upload Area (Dynamic based on state) --- */}
        {imageUri ? (
          // Filled State (Matches screen.jpg)
          <View style={styles.previewContainer}>
            <View style={styles.imageWrapper}>
              <Image
                source={{ uri: imageUri }}
                style={styles.previewImage}
                resizeMode="cover"
              />
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => setImageUri(null)}
              >
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.changeImageButton}
              onPress={handleSelectImage}
            >
              <Text style={styles.changeImageText}>Change Image</Text>
            </TouchableOpacity>
          </View>
        ) : (
          // Empty State (Matches shop.png dashed box)
          <TouchableOpacity
            style={styles.uploadBox}
            onPress={handleSelectImage}
            activeOpacity={0.8}
          >
            <Image
              source={{ uri: ICONS.camera }}
              style={styles.uploadIconMain}
            />
            <Text style={styles.uploadBoxTitle}>Take a high-quality photo</Text>
            <Text style={styles.uploadBoxSub}>Tap here to open camera</Text>

            <View style={styles.innerUploadBtn}>
              <Text style={styles.innerUploadBtnText}>Take Photo</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* --- Guidelines Section (Matches shop.png) --- */}
        {!imageUri && (
          <View style={styles.guidelinesContainer}>
            <Text style={styles.guidelinesTitle}>Photo Guidelines</Text>

            <View style={styles.guidelineRow}>
              <View style={styles.iconCircle}>
                <Image
                  source={{ uri: ICONS.sun }}
                  style={styles.guidelineIcon}
                />
              </View>
              <Text style={styles.guidelineText}>
                Use bright, natural lighting.
              </Text>
            </View>

            <View style={styles.guidelineRow}>
              <View style={styles.iconCircle}>
                <Image
                  source={{ uri: ICONS.camera }}
                  style={styles.guidelineIcon}
                />
              </View>
              <Text style={styles.guidelineText}>
                Ensure the image is clear and not blurry.
              </Text>
            </View>

            <View style={styles.guidelineRow}>
              <View style={styles.iconCircle}>
                <Image
                  source={{ uri: ICONS.store }}
                  style={styles.guidelineIcon}
                />
              </View>
              <Text style={styles.guidelineText}>Showcase your storefront</Text>
            </View>
          </View>
        )}
        {/* --- Catalog Images Section (BRAND & BOTH only, max 5, <=500KB) --- */}
        {isBrandOrBoth && (
          <View style={styles.catalogSection}>
            <View style={styles.catalogHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.catalogTitle}>Catalog Images *</Text>
                <Text style={styles.catalogSubtitle}>
                  Required: upload 1–{MAX_CATALOG_IMAGES} photos (auto-compressed under 500 KB each)
                </Text>
              </View>
              <View style={styles.catalogCountBadge}>
                <Text style={styles.catalogCountText}>
                  {catalogImages.length}/{MAX_CATALOG_IMAGES}
                </Text>
              </View>
            </View>

            {catalogImages.length > 0 && (
              <View style={styles.catalogGrid}>
                {catalogImages.map((item, index) => (
                  <View key={`${item.uri}-${index}`} style={styles.catalogThumbWrap}>
                    <Image
                      source={{ uri: item.uri }}
                      style={styles.catalogThumb}
                      resizeMode="cover"
                    />
                    <TouchableOpacity
                      style={styles.catalogRemoveBtn}
                      onPress={() => handleRemoveCatalogImage(index)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.catalogRemoveText}>✕</Text>
                    </TouchableOpacity>
                    {!item.isExisting && item.sizeBytes ? (
                      <View style={styles.catalogSizeBadge}>
                        <Text style={styles.catalogSizeText}>
                          {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            {compressingCatalog ? (
              <View style={styles.catalogCompressingBox}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.catalogCompressingText}>
                  Compressing images under 500 KB...
                </Text>
              </View>
            ) : catalogImages.length < MAX_CATALOG_IMAGES ? (
              <View style={styles.catalogActionsRow}>
                <TouchableOpacity
                  style={styles.catalogActionBtn}
                  onPress={handleAddCatalogFromGallery}
                  activeOpacity={0.8}
                >
                  <Icon name="photo-library" size={18} color={COLORS.primary} />
                  <Text style={styles.catalogActionText}>Add from Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.catalogActionBtn}
                  onPress={handleAddCatalogFromCamera}
                  activeOpacity={0.8}
                >
                  <Icon name="photo-camera" size={18} color={COLORS.primary} />
                  <Text style={styles.catalogActionText}>Take Photo</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.catalogLimitReached}>
                Maximum 5 catalog images selected. Remove one to add another.
              </Text>
            )}
          </View>
        )}
      </ScrollView>

      {/* --- Footer Action --- */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.mainButton, isButtonDisabled && styles.disabledBtn]}
          onPress={handleUpload}
          disabled={isButtonDisabled}
        >
          {uploading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.mainButtonText}>
              {imageUri ? 'Save' : 'Next'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC', // Light grey/white background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#F8FAFC',
  },
  backButton: {
    padding: 4,
  },
  backIcon: {
    width: 24,
    height: 24,
    tintColor: '#1E293B',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 100,
  },
  catalogSection: {
    marginTop: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
  },
  catalogHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  catalogTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
  },
  catalogSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  catalogCountBadge: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  catalogCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  catalogGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  catalogThumbWrap: {
    width: 84,
    height: 84,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    position: 'relative',
  },
  catalogThumb: {
    width: '100%',
    height: '100%',
  },
  catalogRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catalogRemoveText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  catalogSizeBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  catalogSizeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  catalogCompressingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
  },
  catalogCompressingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  catalogActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  catalogActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    paddingVertical: 11,
  },
  catalogActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  catalogLimitReached: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 6,
  },

  // Titles
  mainTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 12,
    lineHeight: 36,
  },
  subTitle: {
    fontSize: 16,
    color: '#475569',
    lineHeight: 24,
    marginBottom: 32,
  },

  // Upload Box (Empty State - Dashed)
  uploadBox: {
    width: '100%',
    borderWidth: 2,
    borderColor: '#CBD5E1', // Light grey border
    borderStyle: 'dashed',
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    marginBottom: 32,
  },
  uploadIconMain: {
    width: 56,
    height: 56,
    tintColor: COLORS.primary,
    marginBottom: 16,
  },
  uploadBoxTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 8,
    textAlign: 'center',
  },
  uploadBoxSub: {
    fontSize: 14,
    color: '#64748B',
    marginBottom: 24,
    textAlign: 'center',
  },
  innerUploadBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  innerUploadBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },

  // Preview State (Filled)
  previewContainer: {
    width: '100%',
    marginBottom: 24,
  },
  imageWrapper: {
    width: '100%',
    height: 250,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 16,
    backgroundColor: '#E2E8F0',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  changeImageButton: {
    width: '100%',
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  changeImageText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 16,
  },

  // Guidelines
  guidelinesContainer: {
    marginTop: 0,
  },
  guidelinesTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 16,
  },
  guidelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  guidelineIcon: {
    width: 20,
    height: 20,
    tintColor: COLORS.primary,
  },
  guidelineText: {
    flex: 1,
    fontSize: 15,
    color: '#334155',
    lineHeight: 22,
  },

  // Footer
  footer: {
    padding: 24,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  mainButton: {
    backgroundColor: COLORS.primary,
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  disabledBtn: {
    backgroundColor: '#94A3B8',
    shadowOpacity: 0,
    elevation: 0,
  },
  mainButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // GUIDE CARD & VIDEO STYLES
  guideCard: {
    backgroundColor: '#F5F2FD',
    borderRadius: 16,
    padding: 12,
    marginTop: 4,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#EFE9FC',
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  guideHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    paddingRight: 8,
  },
  guideIconWrapper: {
    marginRight: 10,
    marginTop: 2,
  },
  guideHeaderTextContainer: {
    flex: 1,
  },
  guideTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  guideSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
  },
  durationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
  },
  durationText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    marginLeft: 4,
  },
  videoCard: {
    width: '100%',
    height: VIDEO_HEIGHT,
    backgroundColor: '#261D44',
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  videoBgImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  videoBgTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(26, 22, 48, 0.24)',
  },
  videoFrameWrapper: {
    height: '100%',
    aspectRatio: 9 / 16,
    position: 'relative',
    overflow: 'hidden',
  },
  videoPlayer: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  videoEdgeFeatherLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 14,
  },
  videoEdgeFeatherRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 14,
  },
  videoTouchOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBottomControls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 34,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  videoTimeText: {
    fontSize: 10,
    fontWeight: '500',
    color: '#FFFFFF',
    minWidth: 64,
  },
  scrubTrack: {
    flex: 1,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderRadius: 1.5,
    marginHorizontal: 8,
    position: 'relative',
    justifyContent: 'center',
  },
  scrubFilled: {
    height: 3,
    backgroundColor: COLORS.primary,
    borderRadius: 1.5,
  },
  scrubThumb: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#FFFFFF',
    top: -3,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
  },
  controlIconBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default ShopImageUploadScreen;

import { AxiosError } from 'axios';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  StatusBar
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { useIsFocused } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useVendorById } from '../../hooks/useVendorQueries';
import {
  useUpdateProfileMutation,
  UpdateProfileRequest,
} from '../../api/hooks/verification';
import { useSubscriptionPlans } from '../../api/hooks/subscription.hook';
import { SubscriptionPlan } from '../../types/subscription.types';
import useAlertStore from '../../store/useAlertStore';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import api from '../../api/api';

const pdVideo = require('../../assets/video/pd.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const VIDEO_HEIGHT = Math.round((SCREEN_WIDTH - 60) * 0.58);

type FormFieldKey = 'ownerName' | 'companyName' | 'email';

interface VendorOwnerItem {
  id: string | number;
  name: string;
  email?: string;
  mobile?: string;
  fssaiLicenceNumber?: string | null;
  city?: string | null;
  state?: string | null;
}

const UpdateProfile = ({ navigation }: AppNavigation) => {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { vendorId } = useAuth();
  const { data: vendor, isLoading: isFetching } = useVendorById();
  const { mutateAsync, isPending: isUpdating } = useUpdateProfileMutation(vendorId!);
  const { data: subscriptionPlans, isLoading: isPlansLoading } = useSubscriptionPlans();
  const showAlert = useAlertStore((state) => state.showAlert);

  // Keyboard & Scroll handling to keep focused text fields just above the keypad
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollYRef = useRef<number>(0);
  const scrollViewHeightRef = useRef<number>(0);
  const restScrollViewHeightRef = useRef<number>(0);
  const formSectionYRef = useRef<number>(0);
  const inputLayoutsRef = useRef<Record<FormFieldKey, { y: number; height: number }>>({
    ownerName: { y: 0, height: 0 },
    companyName: { y: 0, height: 0 },
    email: { y: 0, height: 0 },
  });
  const focusedFieldRef = useRef<FormFieldKey | null>(null);
  const isKeyboardOpenRef = useRef<boolean>(Keyboard.isVisible());
  const keyboardHeightRef = useRef<number>(
    Keyboard.isVisible() ? Keyboard.metrics()?.height ?? 0 : 0,
  );
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  // Video State
  const videoRef = useRef<VideoRef>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoBuffering, setIsVideoBuffering] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(205); // Default 03:25

  // Format MM:SS with leading zero for minutes (e.g. 03:25)
  const formatTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  // Format M:SS for current playback position (e.g. 0:00)
  const formatDisplayTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  const getEffectiveKeyboardHeight = useCallback(
    (rawHeight?: number) => {
      const windowHeight = Dimensions.get('window').height;
      const fallbackHeight = Math.max(300, Math.round(windowHeight * 0.4));
      const candidate = rawHeight ?? keyboardHeightRef.current;
      const normalized =
        typeof candidate === 'number' && candidate > 120
          ? candidate
          : fallbackHeight;
      if (Platform.OS === 'ios') {
        return Math.max(0, normalized - insets.bottom);
      }
      return normalized;
    },
    [insets.bottom],
  );

  const performScrollToField = useCallback(
    (field: FormFieldKey | null, kbHeightOverride?: number) => {
      if (!field || isModalVisibleRef.current) return;

      const fieldLayout = inputLayoutsRef.current[field];
      if (!fieldLayout || fieldLayout.height <= 0) return;

      const currentSvHeight = scrollViewHeightRef.current;
      if (currentSvHeight <= 0) return;

      const restSvHeight = Math.max(
        restScrollViewHeightRef.current,
        currentSvHeight,
      );
      const kbOpen =
        isKeyboardOpenRef.current || kbHeightOverride !== undefined;
      const effectiveKbHeight = kbOpen
        ? getEffectiveKeyboardHeight(kbHeightOverride)
        : 0;

      const visibleSvHeight = kbOpen
        ? Math.min(
            currentSvHeight,
            Math.max(180, restSvHeight - effectiveKbHeight),
          )
        : currentSvHeight;

      const fieldTop = formSectionYRef.current + fieldLayout.y;
      const fieldBottom = fieldTop + fieldLayout.height;
      const currentScrollY = scrollYRef.current;

      const TOP_MARGIN = 16;
      const KEYPAD_GAP = 28;
      const desiredBottomInViewport = Math.max(
        fieldLayout.height + TOP_MARGIN,
        visibleSvHeight - KEYPAD_GAP,
      );

      const visualTop = fieldTop - currentScrollY;
      const visualBottom = fieldBottom - currentScrollY;

      let nextScrollY: number | null = null;
      if (visualBottom > desiredBottomInViewport) {
        nextScrollY = Math.max(0, fieldBottom - desiredBottomInViewport);
      } else if (visualTop < TOP_MARGIN) {
        nextScrollY = Math.max(0, fieldTop - TOP_MARGIN);
      }

      if (nextScrollY !== null && Math.abs(nextScrollY - currentScrollY) > 2) {
        scrollViewRef.current?.scrollTo({ y: nextScrollY, animated: true });
      }
    },
    [getEffectiveKeyboardHeight],
  );

  const scrollToField = useCallback(
    (field: FormFieldKey | null, kbHeightOverride?: number) => {
      if (!field || isModalVisibleRef.current) return;
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      if (verifyScrollTimeoutRef.current) {
        clearTimeout(verifyScrollTimeoutRef.current);
      }

      scrollTimeoutRef.current = setTimeout(() => {
        performScrollToField(field, kbHeightOverride);
      }, 60);

      verifyScrollTimeoutRef.current = setTimeout(() => {
        if (focusedFieldRef.current === field) {
          performScrollToField(field, kbHeightOverride);
        }
      }, 340);
    },
    [performScrollToField],
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      if (isModalVisibleRef.current) return;
      isKeyboardOpenRef.current = true;
      const height = getEffectiveKeyboardHeight(event.endCoordinates?.height);
      keyboardHeightRef.current = height;
      setKeyboardHeight(height);
      if (focusedFieldRef.current) {
        scrollToField(focusedFieldRef.current, height);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      isKeyboardOpenRef.current = false;
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      if (verifyScrollTimeoutRef.current) {
        clearTimeout(verifyScrollTimeoutRef.current);
      }
    };
  }, [getEffectiveKeyboardHeight, scrollToField]);

  const activateFieldScroll = (field: FormFieldKey) => {
    if (isLocked) return;
    focusedFieldRef.current = field;
    if (!isKeyboardOpenRef.current && Keyboard.isVisible()) {
      const height = getEffectiveKeyboardHeight(Keyboard.metrics()?.height);
      isKeyboardOpenRef.current = true;
      keyboardHeightRef.current = height;
      setKeyboardHeight(height);
    }
    if (isKeyboardOpenRef.current) {
      scrollToField(field);
    }
  };

  const handleInputPressIn = (field: FormFieldKey) => {
    if (isLocked) return;
    focusedFieldRef.current = field;
  };

  const handleInputFocus = (field: FormFieldKey) => {
    activateFieldScroll(field);
  };

  const [formData, setFormData] = useState({
    ownerName: '',
    companyName: '',
    email: '',
  });

  const [selectedVendorOwner, setSelectedVendorOwner] = useState<VendorOwnerItem | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [initialPlanId, setInitialPlanId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  const selectedPlan = subscriptionPlans?.find(
    (p: SubscriptionPlan) => String(p.id) === String(selectedPlanId),
  );

  const handleContinueToDetails = () => {
    if (!selectedPlanId) {
      showAlert(
        'Select Subscription Plan',
        'Please select a subscription plan to continue.',
        'error',
      );
      return;
    }
    setStep(2);
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
  };

  // Vendor Owner Modal states
  const [isModalVisible, setIsModalVisible] = useState<boolean>(false);
  const isModalVisibleRef = useRef<boolean>(false);
  isModalVisibleRef.current = isModalVisible;
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vendorOwnersList, setVendorOwnersList] = useState<VendorOwnerItem[]>([]);
  const [isSearchingOwners, setIsSearchingOwners] = useState<boolean>(false);

  useEffect(() => {
    if (vendor) {
      setFormData({
        ownerName: vendor.ownerName || '',
        companyName: vendor.companyName || '',
        email: vendor.email || '',
      });
      if (vendor.vendorOwner) {
        setSelectedVendorOwner({
          id: vendor.vendorOwner.id,
          name: vendor.vendorOwner.name,
          email: vendor.vendorOwner.email,
          mobile: vendor.vendorOwner.mobile,
          fssaiLicenceNumber: vendor.vendorOwner.fssaiLicenceNumber,
        });
      }

      // Check for previously chosen or active subscription plan
      const existingPlanId = vendor.vendorSubscriptions?.[0]?.subscriptionId
        ? String(vendor.vendorSubscriptions[0].subscriptionId)
        : null;

      if (existingPlanId) {
        setSelectedPlanId(existingPlanId);
        setInitialPlanId(existingPlanId);
      }
    }
  }, [vendor]);

  // Default to first available plan if none selected yet and vendor is onboarding
  useEffect(() => {
    if (!selectedPlanId && subscriptionPlans && subscriptionPlans.length > 0) {
      const defaultPlan = String(subscriptionPlans[0].id);
      setSelectedPlanId(defaultPlan);
    }
  }, [subscriptionPlans, selectedPlanId]);

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  // Plan Selection Handler
  const handleSelectPlan = (planId: string) => {
    if (isLocked) {
      showAlert(
        'Subscription Locked',
        'Subscription plan cannot be changed once your account has been verified. Please contact support.',
        'info',
      );
      return;
    }
    setSelectedPlanId(planId);
  };

  // Fetch / search vendor owners from server
  const fetchVendorOwners = async (query: string = '') => {
    try {
      setIsSearchingOwners(true);
      const res = await api.get('/auth/vendor-owner/search', {
        params: { q: query },
      });
      setVendorOwnersList(res.data.data || []);
    } catch (err) {
      console.error('Failed to search vendor owners:', err);
    } finally {
      setIsSearchingOwners(false);
    }
  };

  const handleOpenModal = () => {
    if (isLocked) return;
    setIsModalVisible(true);
    fetchVendorOwners('');
  };

  const handleSelectVendorOwner = (owner: VendorOwnerItem) => {
    setSelectedVendorOwner(owner);
    setIsModalVisible(false);
  };

  const handleClearVendorOwner = () => {
    setSelectedVendorOwner(null);
  };

  const handleUpdate = async () => {
    if (!formData.ownerName || !formData.companyName || !formData.email) {
      showAlert('Missing Fields', 'Please fill in all required details.', 'error');
      return;
    }

    if (!selectedPlanId) {
      showAlert(
        'Subscription Required',
        'Please select a subscription plan to continue.',
        'error',
      );
      return;
    }

    try {
      const payload: UpdateProfileRequest = {
        ...formData,
        vendorOwnerId: selectedVendorOwner ? selectedVendorOwner.id : null,
        subscriptionId: selectedPlanId,
      };

      if (
        vendor?.status === 'NEW' ||
        vendor?.status === 'PROFILE_COMPLETION_NOT_FILLED'
      ) {
        payload.status = 'DOCUMENTS_NOT_VERIFIED';
      }

      await mutateAsync(payload);
      setInitialPlanId(selectedPlanId);
      showAlert(
        'Success',
        'Profile and subscription preferences saved successfully!',
        'success',
        'Outlet',
      );
    } catch (error) {
      showAlert(
        'Error',
        error instanceof AxiosError
          ? error.response?.data?.message
          : 'Failed to update profile.',
        'error',
      );
    }
  };

  const hasChanges = vendor ? (
    formData.ownerName !== (vendor.ownerName || '') ||
    formData.companyName !== (vendor.companyName || '') ||
    formData.email !== (vendor.email || '') ||
    (selectedVendorOwner?.id || null) !== (vendor.vendorOwner?.id || null) ||
    selectedPlanId !== initialPlanId
  ) : false;


  if (isFetching) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  const isLocked = !!vendor?.isApproved;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.headerBar}>
          <TouchableOpacity
            onPress={() => {
              if (step === 2) {
                setStep(1);
                scrollViewRef.current?.scrollTo({ y: 0, animated: false });
              } else {
                navigation.goBack();
              }
            }}
            style={styles.backButton}
          >
            <Icon name="arrow-back" size={24} color="#1F2937" />
          </TouchableOpacity>
          <Text style={styles.headerBarTitle}>
            {step === 1 ? 'Select Subscription Plan' : 'Edit Profile'}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        {/* 2-Step Indicator */}
        <View style={styles.stepIndicatorContainer}>
          <TouchableOpacity
            style={styles.stepItem}
            onPress={() => {
              setStep(1);
              scrollViewRef.current?.scrollTo({ y: 0, animated: false });
            }}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.stepCircle,
                step === 1 ? styles.stepCircleActive : styles.stepCircleCompleted,
              ]}
            >
              {step === 2 ? (
                <Icon name="check" size={14} color="#FFFFFF" />
              ) : (
                <Text style={styles.stepCircleTextActive}>1</Text>
              )}
            </View>
            <Text
              style={[
                styles.stepLabel,
                step === 1 && styles.stepLabelActive,
              ]}
            >
              Subscription
            </Text>
          </TouchableOpacity>

          <View
            style={[
              styles.stepLine,
              step === 2 && styles.stepLineActive,
            ]}
          />

          <TouchableOpacity
            style={styles.stepItem}
            onPress={handleContinueToDetails}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.stepCircle,
                step === 2 && styles.stepCircleActive,
              ]}
            >
              <Text
                style={
                  step === 2
                    ? styles.stepCircleTextActive
                    : styles.stepCircleText
                }
              >
                2
              </Text>
            </View>
            <Text
              style={[
                styles.stepLabel,
                step === 2 && styles.stepLabelActive,
              ]}
            >
              Profile Details
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom:
                Math.max(
                  keyboardHeight > 0
                    ? keyboardHeight + (Platform.OS === 'ios' ? 12 : 24)
                    : 36,
                  (isKeyboardOpenRef.current ? keyboardHeightRef.current : 0) +
                    (Platform.OS === 'ios' ? 12 : 24),
                ) + 40,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onLayout={e => {
            const h = e.nativeEvent.layout.height;
            scrollViewHeightRef.current = h;
            if (!isKeyboardOpenRef.current) {
              restScrollViewHeightRef.current = h;
            }
          }}
          onScroll={e => {
            scrollYRef.current = e.nativeEvent.contentOffset.y;
          }}
          onScrollBeginDrag={() => {
            focusedFieldRef.current = null;
          }}
          scrollEventThrottle={16}
        >
          {step === 2 && (
          <>
          {/* PROFILE SETUP GUIDE WITH EMBEDDED VIDEO */}
          <View style={styles.guideCard}>
            <View style={styles.guideHeaderRow}>
              <View style={styles.guideHeaderLeft}>
                <View style={styles.guideIconWrapper}>
                  <Icon name="smart-display" size={28} color="#7C3AED" />
                </View>
                <View style={styles.guideHeaderTextContainer}>
                  <Text style={styles.guideTitle}>Profile Setup Guide</Text>
                  <Text style={styles.guideSubtitle}>
                    Watch this short video to learn how to fill and update your business details.
                  </Text>
                </View>
              </View>

              <View style={styles.durationBadge}>
                <Icon name="access-time" size={13} color="#7C3AED" />
                <Text style={styles.durationText}>
                  {formatTime(duration || 205)}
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
                  source={pdVideo}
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
                    console.log('pd.mp4 video playback error:', err);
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
                  {formatDisplayTime(currentTime)} / {formatTime(duration || 205)}
                </Text>

                <View style={styles.scrubTrack}>
                  <View
                    style={[
                      styles.scrubFilled,
                      {
                        width: `${
                          duration > 0
                            ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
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
                            ? Math.min(94, Math.max(0, (currentTime / duration) * 100))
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

          {/* Profile Header */}
          <View style={styles.profileSection}>
            <Text style={styles.profileName}>{formData.companyName || 'Business Name'}</Text>
            <View style={[styles.roleBadge, isLocked ? styles.roleBadgeVerified : styles.roleBadgePending]}>
              <Icon
                name={isLocked ? "verified" : "account-circle"}
                size={14}
                color={isLocked ? "#059669" : "#6B7280"}
              />
              <Text style={[styles.roleText, isLocked ? styles.roleTextVerified : styles.roleTextPending]}>
                {isLocked ? 'Verified Merchant' : 'Merchant Account'}
              </Text>
            </View>
          </View>

          {/* Locked Status Banner */}
          {isLocked && (
            <View style={styles.lockedBanner}>
              <Icon name="verified-user" size={20} color="#059669" />
              <View style={styles.lockedContent}>
                <Text style={styles.lockedTitle}>Profile Verified</Text>
                <Text style={styles.lockedDescription}>
                  Your profile has been verified. To make changes, please contact support.
                </Text>
              </View>
            </View>
          )}

          {/* Form Fields */}
          <View
            style={styles.formContainer}
            onLayout={e => {
              formSectionYRef.current = e.nativeEvent.layout.y;
            }}
          >
            {selectedPlan && (
              <View style={styles.selectedPlanSummary}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.selectedPlanSummaryLabel}>
                    Selected Plan
                  </Text>
                  <Text style={styles.selectedPlanSummaryName}>
                    {selectedPlan.name} ({selectedPlan.type}
                    {selectedPlan.vendorType ? ` • ${selectedPlan.vendorType}` : ''})
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setStep(1);
                    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
                  }}
                  style={styles.changePlanBtn}
                  activeOpacity={0.7}
                >
                  <Text style={styles.changePlanBtnText}>
                    {isLocked ? 'View' : 'Change'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <View
              style={styles.inputGroup}
              onLayout={e => {
                inputLayoutsRef.current.ownerName = {
                  y: e.nativeEvent.layout.y,
                  height: e.nativeEvent.layout.height,
                };
              }}
            >
              <Text style={styles.label}>Owner Name *</Text>
              <TextInput
                style={[styles.input, isLocked && styles.disabledInput]}
                value={formData.ownerName}
                onChangeText={(text) => handleInputChange('ownerName', text)}
                placeholder="Enter owner name"
                placeholderTextColor="#9CA3AF"
                editable={!isLocked}
                onPressIn={() => handleInputPressIn('ownerName')}
                onFocus={() => handleInputFocus('ownerName')}
              />
            </View>

            <View
              style={styles.inputGroup}
              onLayout={e => {
                inputLayoutsRef.current.companyName = {
                  y: e.nativeEvent.layout.y,
                  height: e.nativeEvent.layout.height,
                };
              }}
            >
              <Text style={styles.label}>Company Name *</Text>
              <TextInput
                style={[styles.input, isLocked && styles.disabledInput]}
                value={formData.companyName}
                onChangeText={(text) => handleInputChange('companyName', text)}
                placeholder="Enter company name"
                placeholderTextColor="#9CA3AF"
                editable={!isLocked}
                onPressIn={() => handleInputPressIn('companyName')}
                onFocus={() => handleInputFocus('companyName')}
              />
            </View>

            <View
              style={styles.inputGroup}
              onLayout={e => {
                inputLayoutsRef.current.email = {
                  y: e.nativeEvent.layout.y,
                  height: e.nativeEvent.layout.height,
                };
              }}
            >
              <Text style={styles.label}>Shop Email Address *</Text>
              <TextInput
                style={[styles.input, isLocked && styles.disabledInput]}
                value={formData.email}
                onChangeText={(text) => handleInputChange('email', text)}
                placeholder="Enter email address"
                placeholderTextColor="#9CA3AF"
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!isLocked}
                onPressIn={() => handleInputPressIn('email')}
                onFocus={() => handleInputFocus('email')}
              />
            </View>

            {/* BELONGS TO VENDOR OWNER SELECTOR */}
            {/*
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Belongs to Vendor Owner</Text>
              <TouchableOpacity
                style={[
                  styles.ownerCard,
                  selectedVendorOwner ? styles.ownerCardSelected : styles.ownerCardEmpty,
                  isLocked && styles.disabledInput,
                ]}
                onPress={handleOpenModal}
                activeOpacity={0.7}
                disabled={isLocked}
              >
                {selectedVendorOwner ? (
                  <View style={styles.ownerCardContent}>
                    <View style={styles.ownerIconWrapper}>
                      <Icon name="person" size={24} color={COLORS.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.ownerCardName}>{selectedVendorOwner.name}</Text>
                      {selectedVendorOwner.mobile && (
                        <Text style={styles.ownerCardDetail}>📱 {selectedVendorOwner.mobile}</Text>
                      )}
                      {selectedVendorOwner.email && (
                        <Text style={styles.ownerCardDetail}>✉️ {selectedVendorOwner.email}</Text>
                      )}
                      {selectedVendorOwner.fssaiLicenceNumber && (
                        <Text style={styles.ownerCardDetail}>📄 FSSAI: {selectedVendorOwner.fssaiLicenceNumber}</Text>
                      )}
                    </View>
                    {!isLocked && (
                      <TouchableOpacity onPress={handleClearVendorOwner} style={styles.clearOwnerButton}>
                        <Icon name="close" size={20} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                ) : (
                  <View style={styles.ownerCardPlaceholder}>
                    <Icon name="person-search" size={22} color="#6B7280" />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.placeholderText}>Tap to search & select Vendor Owner</Text>
                      <Text style={styles.placeholderSubText}>Link shop under a registered Vendor Owner</Text>
                    </View>
                    <Icon name="chevron-right" size={24} color="#9CA3AF" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
            */}

            {/* Save Changes Action Button */}
            {!isLocked && (
              <View style={styles.buttonContainer}>
                <TouchableOpacity
                  style={[
                    styles.button,
                    (!hasChanges || isUpdating) && styles.buttonDisabled,
                  ]}
                  onPress={handleUpdate}
                  disabled={!hasChanges || isUpdating}
                  activeOpacity={0.8}
                >
                  {isUpdating ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.buttonText}>Save Changes</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
          </>
          )}

          {step === 1 && (
          <View style={styles.formContainer}>
            <View style={styles.subscriptionSection}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <View
                    style={[
                      styles.sectionIconBadge,
                      isLocked && styles.sectionIconBadgeLocked,
                    ]}
                  >
                    <Icon
                      name={isLocked ? 'lock' : 'desktop-windows'}
                      size={18}
                      color={isLocked ? '#059669' : '#7C3AED'}
                    />
                  </View>
                  <Text style={styles.sectionTitle}>Subscription Plan *</Text>
                </View>

                {isLocked ? (
                  <View style={styles.statusPillLocked}>
                    <Icon name="verified" size={13} color="#059669" />
                    <Text style={styles.statusPillLockedText}>
                      Verified & Locked
                    </Text>
                  </View>
                ) : (
                  <View style={styles.statusPillOnboarding}>
                    <Text style={styles.statusPillOnboardingText}>
                      Required Onboarding
                    </Text>
                  </View>
                )}
              </View>

              <Text style={styles.sectionSubtitle}>
                {isLocked
                  ? 'Your account is verified. Subscription plan cannot be changed. Contact support for plan upgrades.'
                  : 'Choose your preferred plan. Amount will be deducted manually.'}
              </Text>

              {isPlansLoading ? (
                <View style={styles.planLoadingBox}>
                  <ActivityIndicator size="small" color="#7C3AED" />
                  <Text style={styles.planLoadingText}>
                    Loading available plans...
                  </Text>
                </View>
              ) : !subscriptionPlans || subscriptionPlans.length === 0 ? (
                <View style={styles.noPlansCard}>
                  <Icon name="info-outline" size={20} color="#6B7280" />
                  <Text style={styles.noPlansText}>
                    No active subscription plans available at the moment. Please
                    contact admin.
                  </Text>
                </View>
              ) : (
                <View style={styles.plansList}>
                  {subscriptionPlans.map((plan: SubscriptionPlan) => {
                    const isSelected = selectedPlanId === String(plan.id);
                    const isMonthly = plan.type === 'MONTHLY';

                    return (
                      <TouchableOpacity
                        key={String(plan.id)}
                        style={[
                          styles.planCard,
                          isSelected && styles.planCardSelected,
                          isLocked && styles.planCardLocked,
                        ]}
                        onPress={() => handleSelectPlan(String(plan.id))}
                        activeOpacity={isLocked ? 1 : 0.8}
                      >
                        <View style={styles.planCardTop}>
                          <View style={styles.planBadgeContainer}>
                            <View
                              style={[
                                styles.planTypeTag,
                                isMonthly
                                  ? styles.planTypeTagMonthly
                                  : styles.planTypeTagDaily,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.planTypeTagText,
                                  isMonthly
                                    ? styles.planTypeTagTextMonthly
                                    : styles.planTypeTagTextDaily,
                                ]}
                              >
                                {isMonthly ? 'MONTHLY PASS' : 'DAILY PASS'}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.planTypeTag,
                                {
                                  backgroundColor:
                                    plan.vendorType === 'BOTH'
                                      ? '#FEF3C7'
                                      : plan.vendorType === 'BRAND'
                                      ? '#E0E7FF'
                                      : '#E0F2FE',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.planTypeTagText,
                                  {
                                    color:
                                      plan.vendorType === 'BOTH'
                                        ? '#92400E'
                                        : plan.vendorType === 'BRAND'
                                        ? '#3730A3'
                                        : '#0369A1',
                                  },
                                ]}
                              >
                                {plan.vendorType === 'BOTH'
                                  ? 'PLATFORM + OWN'
                                  : plan.vendorType === 'BRAND'
                                  ? 'OWN BRAND'
                                  : 'PLATFORM ONLY'}
                              </Text>
                            </View>
                            {isMonthly && (
                              <View style={styles.bestValueBadge}>
                                <Text style={styles.bestValueText}>
                                  Popular
                                </Text>
                              </View>
                            )}
                            {isSelected && isLocked && (
                              <View style={styles.currentActiveBadge}>
                                <Text style={styles.currentActiveBadgeText}>
                                  Active Plan
                                </Text>
                              </View>
                            )}
                          </View>

                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                              isLocked && styles.radioCircleLocked,
                            ]}
                          >
                            {isSelected && (
                              <View
                                style={[
                                  styles.radioInner,
                                  isLocked && styles.radioInnerLocked,
                                ]}
                              />
                            )}
                          </View>
                        </View>

                        <View style={styles.planDetailsRow}>
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text
                              style={[
                                styles.planTitle,
                                isSelected && styles.planTitleSelected,
                              ]}
                            >
                              {plan.name}
                            </Text>
                            <Text
                              style={styles.planDescription}
                              numberOfLines={2}
                            >
                              {plan.description ||
                                (isMonthly
                                  ? '30-day uninterrupted store access & customer orders'
                                  : '24-hour pay-as-you-go store access & orders')}
                            </Text>
                          </View>

                          <View style={styles.planPriceContainer}>
                            <Text style={styles.priceCurrency}>₹</Text>
                            <Text style={styles.priceAmount}>{plan.price}</Text>
                            <Text style={styles.priceDuration}>
                              {isMonthly ? '/mo' : '/day'}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.planFeaturesRow}>
                          <View style={styles.featureItem}>
                            <Icon
                              name="check-circle"
                              size={13}
                              color={isSelected ? '#7C3AED' : '#10B981'}
                            />
                            <Text style={styles.featureText}>
                              Unlimited Orders
                            </Text>
                          </View>
                          <View style={styles.featureItem}>
                            <Icon
                              name="check-circle"
                              size={13}
                              color={isSelected ? '#7C3AED' : '#10B981'}
                            />
                            <Text style={styles.featureText}>
                              Instant Payouts
                            </Text>
                          </View>
                          <View style={styles.featureItem}>
                            <Icon
                              name="check-circle"
                              size={13}
                              color={isSelected ? '#7C3AED' : '#10B981'}
                            />
                            <Text style={styles.featureText}>
                              Store Visibility
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Step 1 Continue Button */}
            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={[
                  styles.button,
                  !selectedPlanId && styles.buttonDisabled,
                ]}
                onPress={handleContinueToDetails}
                disabled={!selectedPlanId}
                activeOpacity={0.8}
              >
                <Text style={styles.buttonText}>
                  {isLocked ? 'View Profile Details' : 'Continue'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* VENDOR OWNER SEARCH MODAL */}
      <Modal
        visible={isModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setIsModalVisible(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setIsModalVisible(false)} style={styles.backButton}>
              <Icon name="arrow-back" size={24} color="#1F2937" />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Select Vendor Owner</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Search Box */}
          <View style={styles.modalSearchContainer}>
            <View style={styles.searchBox}>
              <Icon name="search" size={20} color="#9CA3AF" style={{ marginRight: 8 }} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by name, phone, email, or FSSAI..."
                placeholderTextColor="#9CA3AF"
                value={searchQuery}
                onChangeText={(text) => {
                  setSearchQuery(text);
                  fetchVendorOwners(text);
                }}
                autoFocus
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => { setSearchQuery(''); fetchVendorOwners(''); }}>
                  <Icon name="close" size={18} color="#9CA3AF" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Owners List */}
          {isSearchingOwners ? (
            <View style={styles.modalLoading}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={{ marginTop: 8, color: '#6B7280' }}>Searching vendor owners...</Text>
            </View>
          ) : (
            <FlatList
              data={vendorOwnersList}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Icon name="person-off" size={48} color="#D1D5DB" />
                  <Text style={styles.emptyTitle}>No Vendor Owners Found</Text>
                  <Text style={styles.emptySubtitle}>Try searching with a different name, phone, email, or FSSAI number.</Text>
                </View>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.modalOwnerItem}
                  onPress={() => handleSelectVendorOwner(item)}
                  activeOpacity={0.7}
                >
                  <View style={styles.modalOwnerIcon}>
                    <Icon name="person" size={22} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalOwnerName}>{item.name}</Text>
                    <Text style={styles.modalOwnerMeta}>📱 {item.mobile}  •  ✉️ {item.email}</Text>
                    {item.fssaiLicenceNumber ? (
                      <Text style={styles.modalOwnerFssai}>FSSAI: {item.fssaiLicenceNumber}</Text>
                    ) : null}
                  </View>
                  <Icon name="check-circle-outline" size={22} color={COLORS.primary} />
                </TouchableOpacity>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  stepIndicatorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleActive: {
    backgroundColor: COLORS.primary,
  },
  stepCircleCompleted: {
    backgroundColor: '#059669',
  },
  stepCircleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  stepCircleTextActive: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  stepLabelActive: {
    color: '#111827',
    fontWeight: '700',
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 10,
  },
  stepLineActive: {
    backgroundColor: '#059669',
  },
  selectedPlanSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  selectedPlanSummaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6D28D9',
    textTransform: 'uppercase',
  },
  selectedPlanSummaryName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 2,
  },
  changePlanBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  changePlanBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6D28D9',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  backButton: {
    padding: 8,
    borderRadius: 20,
  },
  headerBarTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  profileSection: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 20,
  },
  avatarContainer: {
    marginBottom: 16,
    position: 'relative',
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 4,
  },
  avatarText: {
    fontSize: 32,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  profileName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
  },
  roleBadgeVerified: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  roleBadgePending: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  roleText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  roleTextVerified: {
    color: '#059669',
  },
  roleTextPending: {
    color: '#6B7280',
  },
  lockedBanner: {
    marginHorizontal: 20,
    marginBottom: 24,
    padding: 16,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#DCFCE7',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  lockedContent: {
    flex: 1,
  },
  lockedTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#166534',
    marginBottom: 4,
  },
  lockedDescription: {
    fontSize: 13,
    color: '#15803D',
    lineHeight: 20,
  },
  formContainer: {
    paddingHorizontal: 24,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: '#374151',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#111827',
  },
  disabledInput: {
    backgroundColor: '#F3F4F6',
    color: '#6B7280',
    borderColor: 'transparent',
  },
  ownerCard: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
  },
  ownerCardSelected: {
    backgroundColor: '#F0F9FF',
    borderColor: COLORS.primary,
  },
  ownerCardEmpty: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
  },
  ownerCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ownerIconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerCardName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  ownerCardDetail: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  clearOwnerButton: {
    padding: 6,
  },
  ownerCardPlaceholder: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  placeholderText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  placeholderSubText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 24,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  // SUBSCRIPTION PLAN SECTION
  subscriptionSection: {
    marginTop: 6,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionIconBadgeLocked: {
    backgroundColor: '#ECFDF5',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  statusPillLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  statusPillLockedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  statusPillOnboarding: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusPillOnboardingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 12,
    lineHeight: 16,
  },
  planLoadingBox: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planLoadingText: {
    marginTop: 8,
    fontSize: 13,
    color: '#6B7280',
  },
  noPlansCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 14,
  },
  noPlansText: {
    fontSize: 13,
    color: '#6B7280',
    flex: 1,
  },
  plansList: {
    gap: 12,
  },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  planCardSelected: {
    borderColor: '#7C3AED',
    backgroundColor: '#FAF5FF',
  },
  planCardLocked: {
    backgroundColor: '#FAFAFA',
    opacity: 0.95,
  },
  planCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  planBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  planTypeTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  planTypeTagMonthly: {
    backgroundColor: '#EDE9FE',
  },
  planTypeTagDaily: {
    backgroundColor: '#E0F2FE',
  },
  planTypeTagText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  planTypeTagTextMonthly: {
    color: '#7C3AED',
  },
  planTypeTagTextDaily: {
    color: '#0284C7',
  },
  bestValueBadge: {
    backgroundColor: '#FEF08A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  bestValueText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#854D0E',
  },
  currentActiveBadge: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  currentActiveBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleSelected: {
    borderColor: '#7C3AED',
    backgroundColor: '#FFFFFF',
  },
  radioCircleLocked: {
    borderColor: '#059669',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#7C3AED',
  },
  radioInnerLocked: {
    backgroundColor: '#059669',
  },
  planDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  planTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  planTitleSelected: {
    color: '#7C3AED',
  },
  planDescription: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 16,
  },
  planPriceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceCurrency: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  priceAmount: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111827',
  },
  priceDuration: {
    fontSize: 11,
    fontWeight: '500',
    color: '#6B7280',
    marginLeft: 2,
  },
  planFeaturesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  featureText: {
    fontSize: 11,
    color: '#4B5563',
    fontWeight: '500',
  },
  buttonContainer: {
    marginTop: 24,
    marginBottom: 16,
  },
  button: {
    backgroundColor: COLORS.primary,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: '#E5E7EB',
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  modalSearchContainer: {
    padding: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#111827',
  },
  modalLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
  },
  modalOwnerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    gap: 12,
  },
  modalOwnerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOwnerName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  modalOwnerMeta: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  modalOwnerFssai: {
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: '500',
    marginTop: 2,
  },

  // GUIDE CARD & VIDEO STYLES
  guideCard: {
    backgroundColor: '#F5F2FD',
    borderRadius: 16,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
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
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  guideSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 3,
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
    color: '#7C3AED',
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
    paddingHorizontal: 8,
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
    marginHorizontal: 6,
    position: 'relative',
    justifyContent: 'center',
  },
  scrubFilled: {
    height: 3,
    backgroundColor: '#8B5CF6',
    borderRadius: 1.5,
  },
  scrubThumb: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#8B5CF6',
    top: -2.5,
  },
  controlIconBtn: {
    marginLeft: 6,
    padding: 2,
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default UpdateProfile;
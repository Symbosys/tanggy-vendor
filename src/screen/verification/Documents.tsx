import { NavigationProp, RouteProp, useIsFocused } from '@react-navigation/native';
import React, { useEffect, useState, useRef } from 'react';
import {
  ScrollView,
  View,
  ToastAndroid,
  Image,
  StyleSheet,
  StatusBar,
  TextInput,
  TouchableOpacity,
  Text,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { RootStackParamList } from '../../types/types';
import { useVendorDocumentStore, getFssaiComplianceStatus } from '../../api/hooks/document';
import { useAuth } from '../../context/AuthContext';
import { COLORS } from '../../theme/color';
import { FssaiComplianceModal } from '../../components/fssai/FssaiComplianceModal';

const aadhaarVideo = require('../../assets/video/aadhaar.mp4');
const panVideo = require('../../assets/video/pan.mp4');
const fssaiVideo = require('../../assets/video/fssai.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');

type DocumentType = 'aadhaar' | 'pan' | 'fssai';

interface DocumentVerificationProps {
  navigation: NavigationProp<RootStackParamList>;
  route?: RouteProp<RootStackParamList, 'Documents'>;
}

const DocumentVerification = ({ navigation, route }: DocumentVerificationProps) => {

  const { vendorId } = useAuth();
  const { document, loading, error, fetchDocument, verifyDocument } = useVendorDocumentStore();
  const fssaiStatus = getFssaiComplianceStatus(document);

  const initialStep = route?.params?.step || 'aadhaar';
  const [activeStep, setActiveStep] = useState<DocumentType>(initialStep);
  const [fssaiMode, setFssaiMode] = useState<'license' | 'registration'>('license');
  const [isComplianceModalVisible, setIsComplianceModalVisible] = useState<boolean>(false);
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [panInput, setPanInput] = useState('');
  const [fssaiLicenseInput, setFssaiLicenseInput] = useState('');
  const [fssaiRegInput, setFssaiRegInput] = useState('');

  // Scroll & Keyboard handling to keep input visible above keypad
  const scrollViewRef = useRef<ScrollView>(null);
  const textInputRef = useRef<TextInput>(null);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState<boolean>(false);
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);

  const scrollToInput = () => {
    scrollViewRef.current?.scrollTo({ y: 240, animated: true });
  };

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setIsKeyboardVisible(true);
      scrollToInput();
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setIsKeyboardVisible(false);
      textInputRef.current?.blur();
      setIsInputFocused(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleInputFocus = () => {
    setIsInputFocused(true);
    setTimeout(() => {
      scrollToInput();
    }, 100);
    setTimeout(() => {
      scrollToInput();
    }, 300);
  };

  // Video State for Document Guide steps
  const isFocused = useIsFocused();
  const videoRef = useRef<VideoRef>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoBuffering, setIsVideoBuffering] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(4);

  useEffect(() => {
    setIsInputFocused(false);
    setCurrentTime(0);
    setIsVideoBuffering(true);
    setDuration(activeStep === 'fssai' ? 7.55 : activeStep === 'pan' ? 5.5 : 4);
  }, [activeStep, fssaiMode]);

  // Pause guide video while the FSSAI compliance undertaking modal is open
  useEffect(() => {
    if (isComplianceModalVisible) {
      setIsPaused(true);
    }
  }, [isComplianceModalVisible]);

  const formatTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  const formatDisplayTime = (secs: number) => {
    const totalSecs = Math.max(0, Math.floor(secs));
    const mins = Math.floor(totalSecs / 60);
    const remSecs = totalSecs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  useEffect(() => {
    if (route?.params?.step) {
      setActiveStep(route.params.step);
      if (route.params.step === 'fssai') {
        setFssaiMode('license');
      }
    }
  }, [route?.params?.step]);

  useEffect(() => {
    fetchDocument(vendorId ?? '2');
  }, [fetchDocument]);

  useEffect(() => {
    if (document?.aadhaarNumber) setAadhaarInput(document.aadhaarNumber);
    if (document?.panNumber) setPanInput(document.panNumber);
    const meta = (typeof document?.reason === 'string' ? JSON.parse(document.reason || '{}') : document?.reason) as any;
    if (meta?.fssaiType === 'REGISTRATION_NUMBER') {
      setFssaiMode('registration');
      const regVal =
        meta?.registrationNumber ||
        (document?.fassaiNumber && document.fassaiNumber !== 'UNDERTAKING_90_DAYS'
          ? document.fassaiNumber
          : '');
      if (regVal) setFssaiRegInput(regVal);
    } else if (document?.fassaiNumber && document.fassaiNumber !== 'UNDERTAKING_90_DAYS') {
      setFssaiLicenseInput(document.fassaiNumber);
    }
  }, [document]);

  const documentConfig = {
    aadhaar: {
      title: 'Aadhaar Card',
      subtitle: 'Enter your 12-digit Aadhaar number',
      placeholder: '1234 5678 9012',
      maxLength: 12,
      keyboardType: 'number-pad' as const,
      icon: '📇',
      image: 'https://tse3.mm.bing.net/th/id/OIP._setQBl__4Bpyi8cf4UtSQHaFI?pid=Api&P=0&h=180',
      validate: (val: string) => /^\d{12}$/.test(val),
      errorMsg: 'Please enter a valid 12-digit Aadhaar number',
    },
    pan: {
      title: 'PAN Card',
      subtitle: 'Enter your 10-character PAN number',
      placeholder: 'ABCDE1234F',
      maxLength: 10,
      keyboardType: 'default' as const,
      icon: '🪪',
      image: 'https://img.freepik.com/free-vector/id-document-personal_24877-81921.jpg',
      validate: (val: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(val.toUpperCase()),
      errorMsg: 'Please enter a valid PAN (e.g., ABCDE1234F)',
    },
    fssai: {
      title: fssaiMode === 'license' ? 'FSSAI License' : 'Registration No.',
      subtitle:
        fssaiMode === 'license'
          ? 'Enter your 14-digit FSSAI License number'
          : 'Enter your 14-digit Registration number',
      placeholder: '12345678901234',
      maxLength: 14,
      keyboardType: 'number-pad' as const,
      icon: '🏪',
      image: require('../../assets/image/fassai.png'),
      validate: (val: string) => /^\d{14}$/.test(val),
      errorMsg:
        fssaiMode === 'license'
          ? 'Please enter a valid 14-digit FSSAI License number'
          : 'Please enter a valid 14-digit Registration number',
    },
  };

  const config = documentConfig[activeStep];

  const getCurrentInput = () => {
    switch (activeStep) {
      case 'aadhaar': return aadhaarInput;
      case 'pan': return panInput;
      case 'fssai': return fssaiMode === 'license' ? fssaiLicenseInput : fssaiRegInput;
    }
  };

  const setCurrentInput = (val: string) => {
    switch (activeStep) {
      case 'aadhaar': setAadhaarInput(val); break;
      case 'pan': setPanInput(val); break;
      case 'fssai':
        if (fssaiMode === 'license') {
          setFssaiLicenseInput(val);
        } else {
          setFssaiRegInput(val);
        }
        break;
    }
  };

  const isVerified = () => {
    switch (activeStep) {
      case 'aadhaar': return document?.isAadhaarVerified ?? false;
      case 'pan': return document?.isPanVerified ?? false;
      case 'fssai': return document?.isFassaiVerified ?? false;
    }
  };

  const isInputEditable = () => {
    if (activeStep === 'fssai') {
      return fssaiStatus.type !== 'PERMANENT_LICENSE';
    }
    return !isVerified();
  };

  const hasDocument = () => {
    switch (activeStep) {
      case 'aadhaar': return !!document?.aadhaarNumber;
      case 'pan': return !!document?.panNumber;
      case 'fssai': return !!document?.fassaiNumber && document?.fassaiNumber !== 'UNDERTAKING_90_DAYS';
    }
  };

  const handleVerify = async () => {
    let input = getCurrentInput();

    if (activeStep === 'pan') {
      input = input.toUpperCase();
    }

    if (!config.validate(input)) {
      ToastAndroid.show(config.errorMsg, ToastAndroid.SHORT);
      return;
    }

    try {
      const data = {
        ...(activeStep === 'aadhaar' && { aadhaarNumber: input }),
        ...(activeStep === 'pan' && { panNumber: input }),
        ...(activeStep === 'fssai' && {
          fassaiNumber: input,
          reason:
            fssaiMode === 'license'
              ? {
                  fssaiType: 'PERMANENT_LICENSE' as const,
                  licenseNumber: input,
                  verifiedAt: new Date().toISOString(),
                }
              : {
                  fssaiType: 'REGISTRATION_NUMBER' as const,
                  registrationNumber: input,
                  registeredAt: new Date().toISOString(),
                  fssaiDeadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
                  cycle: 1,
                },
        }),
      };

      await verifyDocument(data);
      ToastAndroid.show(`${config.title} verified successfully!`, ToastAndroid.SHORT);

      if (activeStep === 'aadhaar') {
        setActiveStep('pan');
      } else if (activeStep === 'pan') {
        setActiveStep('fssai');
      } else {
        if (route?.params?.fromAgreement) {
          navigation.reset({ index: 0, routes: [{ name: 'BottomTab' }] });
        } else {
          navigation.reset({ index: 0, routes: [{ name: 'Outlet' }] });
        }
      }
    } catch {
      ToastAndroid.show(error || `Failed to verify ${config.title}`, ToastAndroid.LONG);
    }
  };

  const verifiedCount =
    (document?.isAadhaarVerified ? 1 : 0) +
    (document?.isPanVerified ? 1 : 0) +
    (document?.isFassaiVerified ? 1 : 0);

  const allVerified = verifiedCount === 3 && !fssaiStatus.isWarning;

  return (
    <View style={styles.mainContainer}>
      <StatusBar backgroundColor={COLORS.primary} barStyle="light-content" />
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>✨ Document Verification</Text>
          <Text style={styles.headerSubtitle}>Complete your KYC in 3 simple steps</Text>

          {/* Progress Steps */}
          <View style={styles.progressContainer}>
            {['aadhaar', 'pan', 'fssai'].map((step, index) => {
              const stepVerified =
                (step === 'aadhaar' && document?.isAadhaarVerified) ||
                (step === 'pan' && document?.isPanVerified) ||
                (step === 'fssai' && document?.isFassaiVerified);

              const isActive = activeStep === step;

              return (
                <View key={step} style={styles.progressStep}>
                  <View style={[
                    styles.progressDot,
                    stepVerified && styles.progressDotCompleted,
                    isActive && styles.progressDotActive,
                  ]}>
                    <Text style={[
                      styles.progressDotText,
                      isActive && !stepVerified && styles.progressDotTextActive,
                    ]}>
                      {stepVerified ? '✓' : index + 1}
                    </Text>
                  </View>
                  {index < 2 && <View style={[
                    styles.progressLine,
                    stepVerified && styles.progressLineCompleted,
                  ]} />}
                </View>
              );
            })}
          </View>

          <Text style={styles.progressText}>
            {verifiedCount} of 3 documents verified
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            isKeyboardVisible && { paddingBottom: 280 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        {/* Document Type Selector */}
        <View style={styles.selectorContainer}>
          {(['aadhaar', 'pan', 'fssai'] as DocumentType[]).map((step) => {
            const isActive = activeStep === step;
            const stepVerified =
              (step === 'aadhaar' && document?.isAadhaarVerified) ||
              (step === 'pan' && document?.isPanVerified) ||
              (step === 'fssai' && document?.isFassaiVerified);

            return (
              <TouchableOpacity
                key={step}
                style={[
                  styles.selectorItem,
                  isActive && styles.selectorItemActive,
                  stepVerified && styles.selectorItemVerified,
                ]}
                onPress={() => setActiveStep(step)}
              >
                <Text style={styles.selectorIcon}>{documentConfig[step].icon}</Text>
                <Text style={[
                  styles.selectorText,
                  isActive && styles.selectorTextActive,
                ]}>
                  {documentConfig[step].title}
                </Text>
                {stepVerified && (
                  <View style={styles.verifiedBadge}>
                    <Text style={styles.verifiedBadgeText}>✓</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Main Card */}
        <View style={styles.card}>
          <View style={styles.cardInner}>
            {/* Video Guide for Aadhaar, PAN & FSSAI steps */}
            <View style={styles.videoSection}>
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
                    key={activeStep}
                    ref={videoRef}
                    source={
                      activeStep === 'aadhaar'
                        ? aadhaarVideo
                        : activeStep === 'pan'
                        ? panVideo
                        : fssaiVideo
                    }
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
                      console.log(`${activeStep}.mp4 playback error:`, err);
                    }}
                  />
                  <LinearGradient
                    colors={['rgba(38, 29, 68, 0.92)', 'rgba(38, 29, 68, 0.35)', 'rgba(38, 29, 68, 0)']}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.videoEdgeFeatherLeft}
                    pointerEvents="none"
                  />
                  <LinearGradient
                    colors={['rgba(38, 29, 68, 0)', 'rgba(38, 29, 68, 0.35)', 'rgba(38, 29, 68, 0.92)']}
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
                      <Icon name="play-arrow" size={30} color="#FFFFFF" style={{ marginLeft: 3 }} />
                    </View>
                  )}
                </TouchableOpacity>

                {/* Bottom Video Controls Overlay */}
                <View style={styles.videoBottomControls}>
                  <Text style={styles.videoTimeText}>
                    {formatDisplayTime(currentTime)} /{' '}
                    {formatTime(
                      duration ||
                        (activeStep === 'fssai' ? 7.55 : activeStep === 'pan' ? 5.5 : 4),
                    )}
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

            {/* Title */}
            <View style={styles.titleContainer}>
              <Text style={styles.cardTitle}>{config.title}</Text>
              <Text style={styles.cardSubtitle}>{config.subtitle}</Text>
            </View>

            {/* FSSAI Sub-type Selector (License vs Registration Number) */}
            {activeStep === 'fssai' && fssaiStatus.type !== 'PERMANENT_LICENSE' && (
              <View style={styles.fssaiTypeSelector}>
                <TouchableOpacity
                  style={[
                    styles.fssaiTypeBtn,
                    fssaiMode === 'license' && styles.fssaiTypeBtnActive,
                  ]}
                  onPress={() => {
                    setFssaiMode('license');
                  }}
                  activeOpacity={0.8}
                >
                  <Icon
                    name="verified"
                    size={16}
                    color={fssaiMode === 'license' ? '#FFFFFF' : '#6B7280'}
                  />
                  <Text
                    style={[
                      styles.fssaiTypeBtnText,
                      fssaiMode === 'license' && styles.fssaiTypeBtnTextActive,
                    ]}
                  >
                    FSSAI License
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.fssaiTypeBtn,
                    fssaiMode === 'registration' && styles.fssaiTypeBtnActive,
                  ]}
                  onPress={() => {
                    setFssaiMode('registration');
                  }}
                  activeOpacity={0.8}
                >
                  <Icon
                    name="assignment"
                    size={16}
                    color={fssaiMode === 'registration' ? '#FFFFFF' : '#6B7280'}
                  />
                  <Text
                    style={[
                      styles.fssaiTypeBtnText,
                      fssaiMode === 'registration' && styles.fssaiTypeBtnTextActive,
                    ]}
                  >
                    Registration No.
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Input Field */}
            <View style={styles.inputSection}>
              <View style={styles.inputWrapper}>
                <TextInput
                  ref={textInputRef}
                  key={`${activeStep}-${fssaiMode}`}
                  style={styles.textInput}
                  keyboardType={config.keyboardType}
                  value={getCurrentInput()}
                  onChangeText={val =>
                    setCurrentInput(activeStep === 'pan' ? val.toUpperCase() : val)
                  }
                  maxLength={config.maxLength}
                  placeholder={config.placeholder}
                  editable={isInputEditable()}
                  placeholderTextColor={isInputFocused ? 'transparent' : COLORS.muted}
                  textAlign="center"
                  textAlignVertical="center"
                  autoCapitalize={activeStep === 'pan' ? 'characters' : 'none'}
                  onFocus={handleInputFocus}
                  onBlur={() => setIsInputFocused(false)}
                />
                {isVerified() && (
                  <View style={styles.inputIconVerified}>
                    <Text style={styles.inputIconText}>✓</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Verify Button */}
            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={[
                  styles.button,
                  (loading || !isInputEditable()) && styles.buttonDisabled,
                ]}
                onPress={!loading && isInputEditable() ? handleVerify : undefined}
              >
                <Text style={styles.buttonText}>
                  {loading
                    ? 'Verifying...'
                    : activeStep === 'fssai'
                    ? fssaiStatus.type === 'PERMANENT_LICENSE'
                      ? '✓ Permanent License Verified'
                      : `🔐 Verify ${config.title}`
                    : isVerified()
                    ? '✓ Verified Successfully'
                    : '🔐 Verify Document'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* 90-Day Agreement Skip Option */}
            {activeStep === 'fssai' && fssaiStatus.type !== 'PERMANENT_LICENSE' && (
              <View style={styles.fssaiSkipBox}>
                <View style={styles.fssaiSkipHeader}>
                  <Icon name="assignment-late" size={20} color="#7C3AED" />
                  <Text style={styles.fssaiSkipTitle}>
                    {fssaiStatus.type === 'AGREEMENT_90_DAYS'
                      ? '90-Day Compliance Undertaking'
                      : "Don't have FSSAI License or Registration?"}
                  </Text>
                </View>
                <Text style={styles.fssaiSkipSubtitle}>
                  {fssaiStatus.type === 'AGREEMENT_90_DAYS'
                    ? `Current cycle: ${fssaiStatus.cycle}. Valid for ${fssaiStatus.daysRemaining} more days. You can renew agreement for next 90 days or upload your license.`
                    : 'Skip for 90 days by signing an undertaking agreement to bring your FSSAI license / registration number within 90 days.'}
                </Text>
                <TouchableOpacity
                  style={styles.fssaiAgreementBtn}
                  onPress={() => setIsComplianceModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Icon name="description" size={18} color="#FFFFFF" />
                  <Text style={styles.fssaiAgreementBtnText}>
                    {fssaiStatus.type === 'AGREEMENT_90_DAYS'
                      ? 'Renew Agreement / Upload License'
                      : 'Sign 90-Day Agreement & Skip'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Status Message */}
            {activeStep === 'fssai' ? (
              fssaiStatus.type === 'PERMANENT_LICENSE' ? (
                <View style={styles.successContainer}>
                  <View style={styles.successBadge}>
                    <Text style={styles.successIcon}>✓</Text>
                    <Text style={styles.successText}>
                      Permanent FSSAI License verified & loop stopped
                    </Text>
                  </View>
                </View>
              ) : fssaiStatus.type === 'REGISTRATION_NUMBER' ? (
                <View style={styles.successContainer}>
                  <View
                    style={[
                      styles.successBadge,
                      {
                        borderColor: fssaiStatus.isWarning ? '#EF4444' : '#F59E0B',
                        backgroundColor: fssaiStatus.isWarning ? '#FEF2F2' : '#FFFBEB',
                      },
                    ]}
                  >
                    <Icon
                      name={fssaiStatus.isWarning ? 'warning' : 'schedule'}
                      size={20}
                      color={fssaiStatus.isWarning ? '#EF4444' : '#F59E0B'}
                      style={{ marginRight: 8 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.successText,
                          { color: fssaiStatus.isWarning ? '#991B1B' : '#92400E' },
                        ]}
                      >
                        {fssaiStatus.isWarning
                          ? '⚠️ 90-Day period expired! Please upload your Permanent FSSAI License.'
                          : `Registration No. Active (${fssaiStatus.daysRemaining} days left to upload permanent license)`}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : fssaiStatus.type === 'AGREEMENT_90_DAYS' ? (
                <View style={styles.successContainer}>
                  <View
                    style={[
                      styles.successBadge,
                      {
                        borderColor: fssaiStatus.isWarning ? '#EF4444' : '#7C3AED',
                        backgroundColor: fssaiStatus.isWarning ? '#FEF2F2' : '#F5F3FF',
                      },
                    ]}
                  >
                    <Icon
                      name={fssaiStatus.isWarning ? 'warning' : 'check-circle'}
                      size={20}
                      color={fssaiStatus.isWarning ? '#EF4444' : '#7C3AED'}
                      style={{ marginRight: 8 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.successText,
                          { color: fssaiStatus.isWarning ? '#991B1B' : '#5B21B6' },
                        ]}
                      >
                        {fssaiStatus.isWarning
                          ? '⚠️ Agreement expired! Sign agreement for next 90 days or upload FSSAI.'
                          : `90-Day Agreement Active (Cycle ${fssaiStatus.cycle}) - ${fssaiStatus.daysRemaining} days left`}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : null
            ) : isVerified() ? (
              <View style={styles.successContainer}>
                <View style={styles.successBadge}>
                  <Text style={styles.successIcon}>✓</Text>
                  <Text style={styles.successText}>
                    Document verified and secured
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </View>

        {/* Navigation Buttons */}
        {!allVerified && (
          <View style={styles.navButtonsContainer}>
            {activeStep !== 'aadhaar' && (
              <TouchableOpacity
                style={styles.navButton}
                onPress={() => {
                  if (activeStep === 'pan') setActiveStep('aadhaar');
                  else if (activeStep === 'fssai') setActiveStep('pan');
                }}
              >
                <Text style={styles.navButtonText}>← Previous</Text>
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }} />
            {activeStep !== 'fssai' && (
              <TouchableOpacity
                style={styles.navButton}
                onPress={() => {
                  if (activeStep === 'aadhaar') setActiveStep('pan');
                  else if (activeStep === 'pan') setActiveStep('fssai');
                }}
              >
                <Text style={styles.navButtonText}>Next →</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Complete Button */}
        {allVerified && (
          <TouchableOpacity
            style={styles.completeButton}
            onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Outlet' }] })}
          >
            <Text style={styles.completeButtonText}>
              🎉 Complete Verification & Continue
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>
      </KeyboardAvoidingView>

      {/* FSSAI Compliance Undertaking Modal */}
      <FssaiComplianceModal
        visible={isComplianceModalVisible}
        navigation={navigation}
        onClose={() => setIsComplianceModalVisible(false)}
        onSuccess={() => {
          setIsComplianceModalVisible(false);
          if (route?.params?.fromAgreement) {
            navigation.reset({ index: 0, routes: [{ name: 'BottomTab' }] });
          } else {
            navigation.reset({ index: 0, routes: [{ name: 'Outlet' }] });
          }
        }}
        document={document}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    elevation: 8,
    shadowColor: COLORS.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  headerContent: {
    paddingHorizontal: 24,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
    marginBottom: 4,
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: 14,
    color: COLORS.primaryLight,
    textAlign: 'center',
    marginBottom: 14,
    fontWeight: '500',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  progressStep: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  progressDotActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
    transform: [{ scale: 1.1 }],
  },
  progressDotCompleted: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  progressDotText: {
    color: COLORS.white,
    fontWeight: 'bold',
    fontSize: 14,
  },
  progressDotTextActive: {
    color: COLORS.primary,
  },
  progressLine: {
    width: 32,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    marginHorizontal: 4,
  },
  progressLineCompleted: {
    backgroundColor: COLORS.success,
  },
  progressText: {
    color: COLORS.primaryLight,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  selectorContainer: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 6,
    marginBottom: 20,
    elevation: 3,
    shadowColor: COLORS.primaryDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  selectorItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 16,
  },
  selectorItemActive: {
    backgroundColor: COLORS.primary,
  },
  selectorItemVerified: {
    backgroundColor: '#f0fdf4',
  },
  selectorIcon: {
    fontSize: 22,
    marginBottom: 4,
  },
  selectorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  selectorTextActive: {
    color: COLORS.white,
    fontWeight: '700',
  },
  verifiedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: COLORS.success,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedBadgeText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  card: {
    borderRadius: 28,
    backgroundColor: COLORS.surface,
    elevation: 4,
    shadowColor: COLORS.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardInner: {
    padding: 24,
  },
  imageSection: {
    position: 'relative',
    alignItems: 'center',
    marginBottom: 24,
    paddingVertical: 16,
  },
  imageDecorationLeft: {
    position: 'absolute',
    left: -15,
    top: 15,
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: COLORS.primaryLight,
    opacity: 0.6,
  },
  imageDecorationRight: {
    position: 'absolute',
    right: -15,
    bottom: 15,
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.highlight,
    opacity: 0.7,
  },
  imageContainer: {
    backgroundColor: COLORS.background,
    borderRadius: 24,
    padding: 18,
    borderWidth: 2,
    borderColor: COLORS.primaryLight,
    borderStyle: 'dashed',
  },
  image: {
    height: 150,
    width: 210,
  },
  titleContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  cardTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },
  cardSubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  fssaiTypeSelector: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20,
    gap: 8,
  },
  fssaiTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 6,
  },
  fssaiTypeBtnActive: {
    backgroundColor: COLORS.primary,
    elevation: 2,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  fssaiTypeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B7280',
  },
  fssaiTypeBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  fssaiSkipBox: {
    marginTop: 16,
    padding: 16,
    backgroundColor: '#F5F3FF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
  },
  fssaiSkipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  fssaiSkipTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#5B21B6',
    flex: 1,
  },
  fssaiSkipSubtitle: {
    fontSize: 12,
    color: '#6D28D9',
    lineHeight: 17,
    marginBottom: 12,
  },
  fssaiAgreementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7C3AED',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 8,
    elevation: 2,
  },
  fssaiAgreementBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
  inputSection: {
    marginBottom: 22,
  },
  inputWrapper: {
    position: 'relative',
    backgroundColor: COLORS.background,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    justifyContent: 'center',
  },
  textInput: {
    width: '100%',
    fontSize: 20,
    fontWeight: '600',
    backgroundColor: COLORS.background,
    borderRadius: 16,
    textAlign: 'center',
    textAlignVertical: 'center',
    paddingVertical: 15,
    paddingHorizontal: 20,
    includeFontPadding: false,
    color: COLORS.textPrimary,
  },
  inputIconVerified: {
    position: 'absolute',
    right: 16,
    top: '50%',
    transform: [{ translateY: -15 }],
    backgroundColor: COLORS.success,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputIconText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  buttonContainer: {
    marginBottom: 16,
  },
  button: {
    backgroundColor: COLORS.secondary,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    elevation: 4,
    shadowColor: COLORS.secondary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  buttonDisabled: {
    backgroundColor: COLORS.border,
    elevation: 0,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: 'bold',
  },
  successContainer: {
    alignItems: 'center',
  },
  successBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F8F0',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.success,
  },
  successIcon: {
    fontSize: 18,
    marginRight: 8,
    color: COLORS.success,
  },
  successText: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: '600',
  },
  navButtonsContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  navButton: {
    backgroundColor: COLORS.surface,
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    elevation: 2,
    shadowColor: COLORS.primaryDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  navButtonText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: '600',
  },
  completeButton: {
    backgroundColor: COLORS.success,
    paddingVertical: 18,
    borderRadius: 16,
    alignItems: 'center',
    elevation: 4,
    shadowColor: COLORS.success,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    marginBottom: 16,
  },
  completeButtonText: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: 'bold',
  },
  bottomSpacer: {
    height: 40,
  },

  // VIDEO STYLES
  videoSection: {
    width: '100%',
    marginBottom: 20,
    alignItems: 'center',
  },
  videoCard: {
    width: '100%',
    height: 195,
    backgroundColor: '#261D44',
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#8719C6',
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
    backgroundColor: '#8719C6',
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
    borderColor: '#8719C6',
  },
  controlIconBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default DocumentVerification;

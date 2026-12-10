import { zodResolver } from '@hookform/resolvers/zod';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Controller, useForm as useRHForm } from 'react-hook-form';
import {
    ActivityIndicator,
    Dimensions,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import MaterialIcon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { useIsFocused } from '@react-navigation/native';
import { z } from 'zod';
import Loader from '../../components/ui/Loader';
import { useAuth } from '../../context/AuthContext';
import { useVendorById } from '../../hooks/useVendorQueries';
import { createBankAccount } from '../../services/bank.service';
import useAlertStore from '../../store/useAlertStore';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import { CreateVendorBankAccountValidator } from '../../validations/bank.validator';

const bankVideo = require('../../assets/video/bank.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const VIDEO_HEIGHT = Math.round((SCREEN_WIDTH - 66) * 0.58);

// Extend the imported schema with confirmAccountNumber for the form
const BankAccountFormSchema = CreateVendorBankAccountValidator.extend({
    confirmAccountNumber: z.string().min(1, "Please confirm your account number"),
}).refine((data) => data.accountNumber === data.confirmAccountNumber, {
    message: "Account numbers do not match",
    path: ["confirmAccountNumber"],
});

type BankAccountFormValues = z.infer<typeof BankAccountFormSchema>;

type BankFormFieldKey =
    | 'accountHolder'
    | 'bankName'
    | 'accountNumber'
    | 'confirmAccountNumber'
    | 'ifsc'
    | 'branch';

const BankAccountScreen = ({ navigation }: AppNavigation) => {
    const { vendorId } = useAuth();
    const [loading, setLoading] = useState(false);
    const { showAlert } = useAlertStore();
    const { data: vendor } = useVendorById();
    const isFocused = useIsFocused();

    // Video State for Bank Details Guide
    const videoRef = useRef<VideoRef>(null);
    const [isPaused, setIsPaused] = useState<boolean>(false);
    const [isMuted, setIsMuted] = useState<boolean>(false);
    const [isVideoBuffering, setIsVideoBuffering] = useState<boolean>(true);
    const [currentTime, setCurrentTime] = useState<number>(0);
    const [duration, setDuration] = useState<number>(4);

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

    // Keyboard & Scroll handling to keep focused text fields just above the keypad
    const scrollViewRef = useRef<ScrollView>(null);
    const scrollYRef = useRef<number>(0);
    const scrollViewHeightRef = useRef<number>(0);
    const restScrollViewHeightRef = useRef<number>(0);
    const formContainerYRef = useRef<number>(0);
    const footerHeightRef = useRef<number>(88);
    const inputLayoutsRef = useRef<Record<BankFormFieldKey, { y: number; height: number }>>({
        accountHolder: { y: 0, height: 0 },
        bankName: { y: 0, height: 0 },
        accountNumber: { y: 0, height: 0 },
        confirmAccountNumber: { y: 0, height: 0 },
        ifsc: { y: 0, height: 0 },
        branch: { y: 0, height: 0 },
    });
    const focusedFieldRef = useRef<BankFormFieldKey | null>(null);
    const isKeyboardOpenRef = useRef<boolean>(Keyboard.isVisible());
    const keyboardHeightRef = useRef<number>(
        Keyboard.isVisible() ? Keyboard.metrics()?.height ?? 0 : 0,
    );
    const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const verifyScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [keyboardHeight, setKeyboardHeight] = useState<number>(0);
    const [footerHeight, setFooterHeight] = useState<number>(88);

    const getEffectiveKeyboardHeight = useCallback((rawHeight?: number) => {
        const windowHeight = Dimensions.get('window').height;
        const fallbackHeight = Math.max(300, Math.round(windowHeight * 0.4));
        const candidate = rawHeight ?? keyboardHeightRef.current;
        return typeof candidate === 'number' && candidate > 120
            ? candidate
            : fallbackHeight;
    }, []);

    const performScrollToField = useCallback(
        (field: BankFormFieldKey | null, kbHeightOverride?: number) => {
            if (!field) return;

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
            const didResize = currentSvHeight < restSvHeight - 40;

            const visibleSvHeight = kbOpen
                ? didResize
                    ? Math.max(160, currentSvHeight)
                    : Math.max(160, restSvHeight - effectiveKbHeight)
                : Math.max(160, currentSvHeight);

            const fieldTop = formContainerYRef.current + fieldLayout.y;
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
        (field: BankFormFieldKey | null, kbHeightOverride?: number) => {
            if (!field) return;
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

        const showSub = Keyboard.addListener(showEvent, event => {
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

    const activateFieldScroll = (field: BankFormFieldKey) => {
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

    const handleInputPressIn = (field: BankFormFieldKey) => {
        focusedFieldRef.current = field;
    };

    const handleInputFocus = (field: BankFormFieldKey) => {
        activateFieldScroll(field);
    };

    const handleInputPress = (field: BankFormFieldKey) => {
        activateFieldScroll(field);
    };

    const handleInputBlur = (field: BankFormFieldKey) => {
        if (focusedFieldRef.current === field) {
            focusedFieldRef.current = null;
        }
    };

    const {
        control,
        handleSubmit,
        formState: { errors },
    } = useRHForm<BankAccountFormValues>({
        resolver: zodResolver(BankAccountFormSchema),
        defaultValues: {
            accountHolder: '',
            bankName: '',
            accountNumber: '',
            confirmAccountNumber: '',
            ifsc: '',
            branch: '',
        },
    });

    const onSubmit = async (data: BankAccountFormValues) => {
        if (!vendorId) {
            showAlert("Error", "Vendor ID missing", "error");
            return;
        }

        try {
            setLoading(true);
            await createBankAccount({
                vendorId,
                accountHolder: data.accountHolder,
                bankName: data.bankName,
                accountNumber: data.accountNumber,
                ifsc: data.ifsc,
                branch: data.branch || "",
            });

            // Navigate back to Outlet to trigger status check and next flow
            // navigation.reset({
            //     index: 0,
            //     routes: [{ name: 'Outlet' }],
            // });
            if (vendor?.status === 'APPROVED') {
                navigation.goBack();
            } else {
                navigation.navigate('SignatureUpload');
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) return <Loader />;

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 10 }}>
                    <Icon name="arrow-left" size={24} color={COLORS.textPrimary} />
                </TouchableOpacity>
                <Text style={{ fontSize: 18, fontWeight: '700', color: COLORS.textPrimary }}>Bank Details</Text>
                <View style={{ width: 44 }} />
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={{ flex: 1 }}
            >
                <ScrollView
                    ref={scrollViewRef}
                    contentContainerStyle={[
                        styles.scrollContent,
                        {
                            paddingBottom: Math.max(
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
                        const layoutHeight = e.nativeEvent.layout.height;
                        scrollViewHeightRef.current = layoutHeight;
                        if (!isKeyboardOpenRef.current) {
                            restScrollViewHeightRef.current = layoutHeight;
                        }
                    }}
                    onScroll={e => {
                        scrollYRef.current = e.nativeEvent.contentOffset.y;
                    }}
                    onScrollBeginDrag={() => {
                        if (scrollTimeoutRef.current) {
                            clearTimeout(scrollTimeoutRef.current);
                            scrollTimeoutRef.current = null;
                        }
                        if (verifyScrollTimeoutRef.current) {
                            clearTimeout(verifyScrollTimeoutRef.current);
                            verifyScrollTimeoutRef.current = null;
                        }
                    }}
                    scrollEventThrottle={16}
                >
                    <View style={styles.headerSection}>
                        <Text style={styles.title}>Add Bank Account</Text>
                        <Text style={styles.subtitle}>
                            Provide your bank details to receive payouts directly.
                        </Text>
                    </View>

                    {/* --- Bank Details Guide Video Card --- */}
                    <View style={styles.guideCard}>
                        <View style={styles.guideHeaderRow}>
                            <View style={styles.guideHeaderLeft}>
                                <View style={styles.guideIconWrapper}>
                                    <MaterialIcon name="smart-display" size={26} color="#7C3AED" />
                                </View>
                                <View style={styles.guideHeaderTextContainer}>
                                    <Text style={styles.guideTitle}>Bank Details Guide</Text>
                                    <Text style={styles.guideSubtitle}>
                                        Watch this short video to learn how to add your bank account details.
                                    </Text>
                                </View>
                            </View>

                            <View style={styles.durationBadge}>
                                <MaterialIcon name="access-time" size={13} color="#7C3AED" />
                                <Text style={styles.durationText}>{formatTime(duration || 4)}</Text>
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
                                    source={bankVideo}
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
                                        console.log('bank.mp4 playback error:', err);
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
                                        <MaterialIcon name="play-arrow" size={30} color="#FFFFFF" style={{ marginLeft: 3 }} />
                                    </View>
                                )}
                            </TouchableOpacity>

                            {/* Bottom Video Controls Overlay */}
                            <View style={styles.videoBottomControls}>
                                <Text style={styles.videoTimeText}>
                                    {formatDisplayTime(currentTime)} / {formatTime(duration || 4)}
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
                                    <MaterialIcon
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

                    <View
                        style={styles.formContainer}
                        onLayout={e => {
                            formContainerYRef.current = e.nativeEvent.layout.y;
                        }}
                    >
                        {/* Account Holder Name */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.accountHolder = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>Account Holder Name *</Text>
                            <Controller
                                control={control}
                                name="accountHolder"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.accountHolder && styles.inputError]}
                                        placeholder="Ex. John Doe"
                                        placeholderTextColor="#9CA3AF"
                                        onPressIn={() => handleInputPressIn('accountHolder')}
                                        onPress={() => handleInputPress('accountHolder')}
                                        onFocus={() => handleInputFocus('accountHolder')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('accountHolder');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                    />
                                )}
                            />
                            {errors.accountHolder && (
                                <Text style={styles.errorText}>{errors.accountHolder.message}</Text>
                            )}
                        </View>

                        {/* Bank Name */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.bankName = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>Bank Name *</Text>
                            <Controller
                                control={control}
                                name="bankName"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.bankName && styles.inputError]}
                                        placeholder="Ex. HDFC Bank"
                                        placeholderTextColor="#9CA3AF"
                                        onPressIn={() => handleInputPressIn('bankName')}
                                        onPress={() => handleInputPress('bankName')}
                                        onFocus={() => handleInputFocus('bankName')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('bankName');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                    />
                                )}
                            />
                            {errors.bankName && (
                                <Text style={styles.errorText}>{errors.bankName.message}</Text>
                            )}
                        </View>

                        {/* Account Number */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.accountNumber = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>Account Number *</Text>
                            <Controller
                                control={control}
                                name="accountNumber"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.accountNumber && styles.inputError]}
                                        placeholder="Enter Account Number"
                                        placeholderTextColor="#9CA3AF"
                                        keyboardType="number-pad"
                                        onPressIn={() => handleInputPressIn('accountNumber')}
                                        onPress={() => handleInputPress('accountNumber')}
                                        onFocus={() => handleInputFocus('accountNumber')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('accountNumber');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                        secureTextEntry
                                    />
                                )}
                            />
                            {errors.accountNumber && (
                                <Text style={styles.errorText}>{errors.accountNumber.message}</Text>
                            )}
                        </View>

                        {/* Confirm Account Number */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.confirmAccountNumber = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>Confirm Account Number *</Text>
                            <Controller
                                control={control}
                                name="confirmAccountNumber"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.confirmAccountNumber && styles.inputError]}
                                        placeholder="Re-enter Account Number"
                                        placeholderTextColor="#9CA3AF"
                                        keyboardType="number-pad"
                                        onPressIn={() => handleInputPressIn('confirmAccountNumber')}
                                        onPress={() => handleInputPress('confirmAccountNumber')}
                                        onFocus={() => handleInputFocus('confirmAccountNumber')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('confirmAccountNumber');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                    />
                                )}
                            />
                            {errors.confirmAccountNumber && (
                                <Text style={styles.errorText}>{errors.confirmAccountNumber.message}</Text>
                            )}
                        </View>

                        {/* IFSC Code */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.ifsc = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>IFSC Code *</Text>
                            <Controller
                                control={control}
                                name="ifsc"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.ifsc && styles.inputError]}
                                        placeholder="Ex. HDFC0001234"
                                        placeholderTextColor="#9CA3AF"
                                        autoCapitalize="characters"
                                        onPressIn={() => handleInputPressIn('ifsc')}
                                        onPress={() => handleInputPress('ifsc')}
                                        onFocus={() => handleInputFocus('ifsc')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('ifsc');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                    />
                                )}
                            />
                            {errors.ifsc && (
                                <Text style={styles.errorText}>{errors.ifsc.message}</Text>
                            )}
                        </View>

                        {/* Branch (Optional) */}
                        <View
                            style={styles.inputGroup}
                            onLayout={e => {
                                inputLayoutsRef.current.branch = {
                                    y: e.nativeEvent.layout.y,
                                    height: e.nativeEvent.layout.height,
                                };
                            }}
                        >
                            <Text style={styles.label}>Branch (Optional)</Text>
                            <Controller
                                control={control}
                                name="branch"
                                render={({ field: { onChange, onBlur, value } }) => (
                                    <TextInput
                                        style={[styles.input, errors.branch && styles.inputError]}
                                        placeholder="Ex. Indiranagar"
                                        placeholderTextColor="#9CA3AF"
                                        onPressIn={() => handleInputPressIn('branch')}
                                        onPress={() => handleInputPress('branch')}
                                        onFocus={() => handleInputFocus('branch')}
                                        onBlur={() => {
                                            onBlur();
                                            handleInputBlur('branch');
                                        }}
                                        onChangeText={onChange}
                                        value={value}
                                    />
                                )}
                            />
                            {errors.branch && (
                                <Text style={styles.errorText}>{errors.branch.message}</Text>
                            )}
                        </View>

                        {/* Submit Button inside ScrollView */}
                        <View style={styles.buttonContainer}>
                            <TouchableOpacity style={styles.submitButton} onPress={handleSubmit(onSubmit)}>
                                <Text style={styles.submitButtonText}>Save Details</Text>
                                <Icon name="arrow-right" size={20} color="#FFF" />
                            </TouchableOpacity>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F9FAFB',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: '#fff',
    },
    scrollContent: {
        padding: 20,
        paddingBottom: 24,
    },
    headerSection: {
        marginBottom: 24,
    },
    title: {
        fontSize: 24,
        fontWeight: '800',
        color: '#111827',
        marginBottom: 8,
    },
    subtitle: {
        fontSize: 14,
        color: '#6B7280',
        lineHeight: 20,
    },
    formContainer: {
        gap: 16,
    },
    inputGroup: {
        marginBottom: 4,
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
        color: '#374151',
        marginBottom: 8,
    },
    input: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E5E7EB',
        borderRadius: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        fontSize: 15,
        color: '#111827',
    },
    inputError: {
        borderColor: '#EF4444',
    },
    errorText: {
        color: '#EF4444',
        fontSize: 12,
        marginTop: 4,
        marginLeft: 4,
    },
    footer: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        padding: 16,
        backgroundColor: '#F9FAFB',
        borderTopWidth: 1,
        borderTopColor: '#E5E7EB',
    },
    buttonContainer: {
        marginTop: 20,
        marginBottom: 16,
    },
    submitButton: {
        backgroundColor: COLORS.primary,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 16,
        borderRadius: 16,
        gap: 8,
        shadowColor: COLORS.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 4,
    },
    submitButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },

    // GUIDE CARD & VIDEO STYLES
    guideCard: {
        backgroundColor: '#F5F2FD',
        borderRadius: 16,
        padding: 12,
        marginHorizontal: 16,
        marginTop: 10,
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
        backgroundColor: '#7C3AED',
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
        borderColor: '#7C3AED',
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

export default BankAccountScreen;

import React, { useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    StatusBar,
    ToastAndroid,
    ActivityIndicator,
    Image,
    Dimensions,
    ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import SignatureScreen, { SignatureViewRef } from 'react-native-signature-canvas';
import Icon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { NavigationProp, useIsFocused } from '@react-navigation/native';
import { RootStackParamList } from '../../types/types';
import { COLORS } from '../../theme/color';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/api';
import { useVendorById } from '../../hooks/useVendorQueries';

const signatureVideo = require('../../assets/video/signature.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');
const { height, width: SCREEN_WIDTH } = Dimensions.get('window');
const VIDEO_HEIGHT = Math.round((SCREEN_WIDTH - 72) * 0.58);

interface SignatureUploadProps {
    navigation: NavigationProp<RootStackParamList>;
}

const SignatureUpload: React.FC<SignatureUploadProps> = ({ navigation }) => {
    const [loading, setLoading] = useState(false);
    const [scrollEnabled, setScrollEnabled] = useState(true); // State to control scroll
    const { vendorId } = useAuth();
    const { data: vendor, refetch: refetchVendor } = useVendorById();
    const signatureRef = useRef<SignatureViewRef>(null);

    const existingSignatureUrl = vendor?.signature?.url;

    // Video State for Signature Guide
    const isFocused = useIsFocused();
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

    const handleEmpty = () => {
        ToastAndroid.show('Please provide a signature', ToastAndroid.SHORT);
    };

    const handleClear = () => {
        signatureRef.current?.clearSignature();
    };

    const handleConfirm = () => {
        signatureRef.current?.readSignature();
    };

    // Functions to toggle scroll
    const handleBegin = () => setScrollEnabled(false);
    const handleEnd = () => setScrollEnabled(true);

    const handleOK = async (signature: string) => {
        setLoading(true);
        try {
            // Guarantee signature image payload is under 2 MB (2,097,152 bytes)
            let signatureUri = signature;
            const approxSizeBytes = Math.round(signatureUri.length * 0.75);
            if (approxSizeBytes > 2097152) {
                const maxCharLength = Math.floor(2097152 / 0.75);
                signatureUri = signatureUri.substring(0, maxCharLength);
            }

            const formData = new FormData();

            formData.append('signature', {
                uri: signatureUri,
                type: 'image/png',
                name: 'signature.png',
            } as any);

            if (vendor?.status !== 'APPROVED') {
                formData.append('status', 'PENDING');
            }

            const response = await api.put(`/vendor/${vendorId}`, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });

            if (response.data.success) {
                await refetchVendor();
                ToastAndroid.show('Signature submitted successfully!', ToastAndroid.SHORT);
                if (vendor?.status === 'APPROVED') {
                    navigation.goBack();
                } else {
                    navigation.reset({ index: 0, routes: [{ name: 'Outlet' }] });
                }
            } else {
                throw new Error(response.data.message || 'Submission failed');
            }
        } catch (error) {
            console.error(error);
            ToastAndroid.show('Failed to submit signature', ToastAndroid.LONG);
        } finally {
            setLoading(false);
        }
    };

    const renderExistingSignaturePreview = () => (
        <View style={styles.previewContainer}>
            <Text style={styles.previewTitle}>Existing Signature</Text>
            <View style={styles.previewWrapper}>
                {existingSignatureUrl ? (
                    <Image
                        source={{ uri: existingSignatureUrl }}
                        style={styles.previewImage}
                    />
                ) : (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                )}
            </View>
        </View>
    );

    const renderSignaturePad = () => (
        <View style={styles.content}>
            {/* --- Signature Guide Video Card --- */}
            <View style={styles.guideCard}>
                <View style={styles.guideHeaderRow}>
                    <View style={styles.guideHeaderLeft}>
                        <View style={styles.guideIconWrapper}>
                            <Icon name="smart-display" size={26} color="#7C3AED" />
                        </View>
                        <View style={styles.guideHeaderTextContainer}>
                            <Text style={styles.guideTitle}>Signature Guide</Text>
                            <Text style={styles.guideSubtitle}>
                                Watch this short video to learn how to submit your digital signature.
                            </Text>
                        </View>
                    </View>

                    <View style={styles.durationBadge}>
                        <Icon name="access-time" size={13} color="#7C3AED" />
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
                            source={signatureVideo}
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
                                console.log('signature.mp4 playback error:', err);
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

            <Text style={styles.mainTitle}>Digital Signature</Text>
            <Text style={styles.subTitle}>
                Your signature is required to verify your business and complete the onboarding process.
            </Text>

            {existingSignatureUrl && renderExistingSignaturePreview()}

            <View style={styles.padContainer}>
                <View style={styles.padWrapper}>
                    <SignatureScreen
                        ref={signatureRef}
                        onOK={handleOK}
                        onEmpty={handleEmpty}
                        onBegin={handleBegin} // Disable scroll when drawing starts
                        onEnd={handleEnd}     // Enable scroll when drawing ends
                        descriptionText="Sign within this box"
                        clearText="Clear"
                        confirmText="Save"
                        webStyle={webStyle}
                        autoClear={false}
                        bgHeight={350}
                    />
                </View>
                <View style={styles.padFooter}>
                    <Text style={styles.padFooterText}>
                        By signing, you agree to our{' '}
                        <Text
                            style={styles.linkText}
                            onPress={() => navigation.navigate('TermsAndConditions' as any)}
                        >
                            Terms & Conditions
                        </Text>
                        {' '}and{' '}
                        <Text
                            style={styles.linkText}
                            onPress={() => navigation.navigate('PrivacyPolicy' as any)}
                        >
                            Privacy Policy
                        </Text>.
                    </Text>
                </View>
            </View>

            <View style={styles.tipsContainer}>
                <View style={styles.tipRow}>
                    <View style={styles.tipDot} />
                    <Text style={styles.tipText}>Use your finger or a stylus for better precision.</Text>
                </View>
                <View style={styles.tipRow}>
                    <View style={styles.tipDot} />
                    <Text style={styles.tipText}>Ensure the signature matches your official documents.</Text>
                </View>
            </View>
        </View>
    );

    return (
        <View style={styles.safeArea}>

            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                    <Image
                        source={{ uri: 'https://cdn-icons-png.flaticon.com/512/271/271220.png' }}
                        style={styles.backIcon}
                    />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Verification</Text>
                <View style={{ width: 24 }} />
            </View>

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                scrollEnabled={scrollEnabled} // Controlled by drawing state
            >
                {renderSignaturePad()}
            </ScrollView>

            <View style={styles.footer}>
                <View style={styles.buttonRow}>
                    <TouchableOpacity style={styles.clearButton} onPress={handleClear} disabled={loading}>
                        <Text style={styles.clearButtonText}>Clear Pad</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.submitButton, loading && styles.disabledBtn]}
                        onPress={handleConfirm}
                        disabled={loading}
                    >
                        {loading ? (
                            <ActivityIndicator color="#FFF" size="small" />
                        ) : (
                            <Text style={styles.submitButtonText}>Proceed</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
};

const webStyle = `
  .m-signature-pad {
    box-shadow: none;
    border: none;
    background-color: transparent;
  }
  .m-signature-pad--body {
    border: none;
    background-color: transparent;
  }
  .m-signature-pad--footer {
    display: none;
  }
  body, html {
    height: 100%;
    margin: 0;
    padding: 0;
    background-color: transparent;
  }
`;

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#F8FAFC',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 16,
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
        flexGrow: 1,
        paddingBottom: 20,
    },
    content: {
        flex: 1,
        paddingHorizontal: 24,
        paddingTop: 8,
    },
    mainTitle: {
        fontSize: 28,
        fontWeight: '800',
        color: '#0F172A',
        marginBottom: 12,
        lineHeight: 36,
    },
    subTitle: {
        fontSize: 15,
        color: '#475569',
        lineHeight: 22,
        marginBottom: 32,
    },
    padContainer: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        overflow: 'hidden',
        shadowColor: '#64748B',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.05,
        shadowRadius: 20,
        elevation: 3,
    },
    padWrapper: {
        width: '100%',
        height: 350,
        backgroundColor: '#F8FAFC',
    },
    padFooter: {
        padding: 16,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
    },
    padFooterText: {
        fontSize: 12,
        color: '#64748B',
        textAlign: 'center',
        fontWeight: '500',
        lineHeight: 18,
    },
    linkText: {
        color: COLORS.primary,
        textDecorationLine: 'underline',
        fontWeight: '700',
    },
    tipsContainer: {
        marginTop: 24,
    },
    tipRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    tipDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: COLORS.primary,
        marginRight: 10,
    },
    tipText: {
        fontSize: 13,
        color: '#64748B',
        fontWeight: '500',
    },
    footer: {
        padding: 24,
        backgroundColor: '#F8FAFC',
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
    },
    buttonRow: {
        flexDirection: 'row',
        gap: 12,
    },
    clearButton: {
        flex: 1,
        height: 56,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    clearButtonText: {
        color: '#64748B',
        fontSize: 16,
        fontWeight: '700',
    },
    submitButton: {
        flex: 2,
        height: 56,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: COLORS.primary,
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
    disabledBtn: {
        backgroundColor: '#94A3B8',
        shadowOpacity: 0,
        elevation: 0,
    },
    previewContainer: {
        marginBottom: 20,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    previewTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#64748B',
        marginBottom: 12,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    previewWrapper: {
        width: '100%',
        height: 100,
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#F1F5F9',
    },
    previewImage: {
        width: '80%',
        height: '80%',
        resizeMode: 'contain',
    },

    // GUIDE CARD & VIDEO STYLES
    guideCard: {
        backgroundColor: '#F5F2FD',
        borderRadius: 16,
        padding: 12,
        marginTop: 4,
        marginBottom: 16,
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

export default SignatureUpload;
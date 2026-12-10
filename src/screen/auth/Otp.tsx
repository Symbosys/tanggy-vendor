import { NavigationProp } from '@react-navigation/native';
import { AxiosError } from 'axios';
import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  NativeSyntheticEvent,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TextInputKeyPressEventData,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import api from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import { RootStackParamList } from '../../types/types';
import { COLORS } from '../../theme/color';

const { width } = Dimensions.get('window');

interface OTPVerificationScreenProps {
  navigation: NavigationProp<RootStackParamList>;
  route: { params?: { mobile?: string; otp?: string } };
}

const OTPVerificationScreen: React.FC<OTPVerificationScreenProps> = ({
  navigation,
  route,
}) => {
  const insets = useSafeAreaInsets();
  const [otp, setOtp] = useState<string[]>(['', '', '', '']);
  const [timer, setTimer] = useState<number>(60);
  const [loading, _setLoading] = useState<boolean>(false);
  const [verifyLoading, setVerifyLoading] = useState<boolean>(false);
  const inputRefs = useRef<Array<TextInput | null>>([]);
  const phoneNumber = route?.params?.mobile;
  const [receivedOtp, setReceivedOtp] = useState<string | undefined>(route?.params?.otp);

  const { login } = useAuth();

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => {
        setTimer(prev => prev - 1);
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleOtpChange = (value: string, index: number) => {
    if (value.length > 1) {
      value = value.charAt(0);
    }

    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Auto focus next input
    if (value && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (
    e: NativeSyntheticEvent<TextInputKeyPressEventData>,
    index: number,
  ) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`;
  };

  const handleResendSMS = async () => {
    setTimer(60);
    setOtp(['', '', '', '']);
    try {
      const res = await api.post('/auth/vendor/request-otp', {
        mobile: phoneNumber,
      });
      if (res.data.success) {
        const newOtp = res.data?.data?.otp;
        if (newOtp) {
          setReceivedOtp(String(newOtp));
        }
        ToastAndroid.show(
          newOtp ? `Your OTP is ${newOtp}` : 'OTP resent successfully',
          ToastAndroid.LONG,
        );
      }
    } catch (error) {
      if (error instanceof AxiosError) {
        ToastAndroid.show(
          error.response?.data.message || 'Failed to resend OTP',
          ToastAndroid.LONG,
        );
      } else {
        ToastAndroid.show('Something went wrong', ToastAndroid.SHORT);
      }
    }
  };

  const handleVerify = async () => {
    const otpCode = otp.join('');
    if (otpCode.length !== 4) {
      ToastAndroid.show('Please enter full OTP', ToastAndroid.SHORT);
      return;
    }
    setVerifyLoading(true);
    try {
      const res = await api.post('/auth/vendor/verify-otp', {
        otp: otpCode,
        mobile: phoneNumber,
      });
      console.log(res.data.success);
      if (res.data.success) {
        await login(res.data?.data?.vendor?.id, res.data?.data?.token);
        navigation.reset({
          index: 0,
          routes: [{ name: 'Outlet' }],
        });
        ToastAndroid.show(res.data.message, ToastAndroid.SHORT);
      }
    } catch (error) {
      if (error instanceof AxiosError) {
        ToastAndroid.show(
          error.response?.data.message || 'Something went wrong',
          ToastAndroid.SHORT,
        );
      } else {
        ToastAndroid.show('Something went wrong', ToastAndroid.SHORT);
      }
    } finally {
      setVerifyLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.logoContainer}>
          <Text style={styles.logoText}>Tanggy</Text>
        </View>
        <Text style={styles.tagline}>Quick & Fresh</Text>
      </View>

      {/* Content */}
      <View style={styles.content}>
        <Text style={styles.title}>Enter verification code</Text>

        <View style={styles.phoneNumberContainer}>
          <Text style={styles.phoneNumberText}>Sent to {phoneNumber}</Text>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Icon
              name="edit"
              size={20}
              color={COLORS.primary}
              style={styles.editIcon}
            />
          </TouchableOpacity>
        </View>
        {receivedOtp ? (
          <Text style={styles.otpHintText}>
            Your OTP is <Text style={styles.otpHintCode}>{receivedOtp}</Text>
          </Text>
        ) : null}

        {/* OTP Input Boxes */}
        <View style={styles.otpContainer}>
          {otp.map((digit, index) => (
            <View key={index} style={styles.otpBox}>
              <TextInput
                ref={ref => {
                  inputRefs.current[index] = ref;
                }}
                style={styles.otpInput}
                value={digit}
                onChangeText={value => handleOtpChange(value, index)}
                onKeyPress={e => handleKeyPress(e, index)}
                keyboardType="number-pad"
                maxLength={1}
                selectTextOnFocus
              />
            </View>
          ))}
        </View>

        {/* Verify Button */}
        <TouchableOpacity
          style={[
            styles.verifyButton,
            (otp.join('').length < 4 || verifyLoading) &&
              styles.verifyButtonDisabled,
          ]}
          onPress={handleVerify}
          disabled={otp.join('').length < 4 || verifyLoading}
        >
          <Text
            style={[
              styles.verifyButtonText,
              (otp.join('').length < 4 || verifyLoading) &&
                styles.verifyButtonTextDisabled,
            ]}
          >
            {verifyLoading ? 'Verifying...' : 'Verify'}
          </Text>
        </TouchableOpacity>

        {/* Footer */}
        <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.timerContainer}>
            <Text style={styles.timerText}>
              {timer > 0 ? (
                <>
                  Get verification code again in{' '}
                  <Text style={styles.timerValue}>{formatTime(timer)}</Text>
                </>
              ) : (
                "Didn't receive the code? You can resend OTP now"
              )}
            </Text>
          </View>

          <View style={styles.buttonsContainer}>
            <TouchableOpacity
              style={[styles.button, timer > 0 && styles.buttonDisabled]}
              disabled={timer > 0 || loading}
              onPress={handleResendSMS}
            >
              <Text
                style={[
                  styles.buttonText,
                  timer > 0 && styles.buttonTextDisabled,
                ]}
              >
                Resend OTP
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 50,
    paddingBottom: 30,
    alignItems: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 10,
  },
  logoText: {
    fontSize: 40,
    fontWeight: '800',
    color: 'white',
    fontStyle: 'italic',
    textShadowColor: COLORS.primaryDark,
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 0,
  },
  tagline: {
    fontSize: 18,
    color: '#ffff',
    fontWeight: '600',
  },
  content: {
    flex: 1,
    backgroundColor: COLORS.secondary,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#000000',
    marginBottom: 15,
  },
  phoneNumberContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  otpHintText: {
    fontSize: 15,
    color: '#666666',
    fontWeight: '500',
    marginBottom: 24,
  },
  otpHintCode: {
    color: COLORS.primary,
    fontWeight: '700',
    letterSpacing: 1,
  },
  phoneNumberText: {
    fontSize: 16,
    color: '#666666',
    marginRight: 8,
  },
  editIcon: {
    marginTop: 2,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 40,
    paddingHorizontal: 5,
  },
  otpBox: {
    width: (width - 80) / 4,
    height: (width - 80) / 4,
    borderRadius: (width - 80) / 4 / 2,
    borderWidth: 3,
    borderColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  otpInput: {
    fontSize: 28,
    fontWeight: '700',
    color: '#000000',
    textAlign: 'center',
    width: '100%',
    height: '100%',
    padding: 0,
  },
  verifyButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
    marginBottom: 20,
  },
  verifyButtonDisabled: {
    backgroundColor: '#E0E0E0',
  },
  verifyButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  verifyButtonTextDisabled: {
    color: '#A0A0A0',
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 40,
  },
  timerContainer: {
    marginBottom: 20,
  },
  timerText: {
    fontSize: 15,
    color: '#666666',
    textAlign: 'center',
  },
  timerValue: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  buttonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 15,
  },
  button: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
  },
  buttonDisabled: {
    backgroundColor: '#E0E0E0',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  buttonTextDisabled: {
    color: '#A0A0A0',
  },
});

export default OTPVerificationScreen;

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ToastAndroid,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import {
  useVendorDocumentStore,
  getFssaiComplianceStatus,
  VendorDocument,
} from '../../api/hooks/document';

interface FssaiComplianceModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  document: VendorDocument | null;
  isLocked?: boolean;
  navigation?: any;
}

export const FssaiComplianceModal: React.FC<FssaiComplianceModalProps> = ({
  visible,
  onClose,
  onSuccess,
  document,
  isLocked = false,
  navigation,
}) => {
  const { verifyDocument, loading, error } = useVendorDocumentStore();
  const status = getFssaiComplianceStatus(document);

  const [agreed, setAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Maximum 3 cycles allowed
  const currentCycle = status.cycle || 0;
  const isMaxCycleReached = currentCycle >= 3;

  // Sign 90-day undertaking agreement
  const handleSignAgreement = async () => {
    if (isMaxCycleReached) {
      ToastAndroid.show('Maximum 3 agreement cycles reached. Please fill your permanent license.', ToastAndroid.LONG);
      return;
    }

    if (!agreed) {
      ToastAndroid.show('Please check the undertaking agreement box to proceed', ToastAndroid.SHORT);
      return;
    }

    try {
      setIsSubmitting(true);
      const nextCycle = currentCycle + 1;
      await verifyDocument({
        isFassaiVerified: true,
        fassaiNumber: 'UNDERTAKING_90_DAYS',
        reason: {
          fssaiType: 'AGREEMENT_90_DAYS',
          agreementSignedAt: new Date().toISOString(),
          fssaiDeadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
          cycle: nextCycle,
          agreed: true,
        },
      });
      ToastAndroid.show(`90-Day Agreement (Cycle ${nextCycle} of 3) signed successfully!`, ToastAndroid.LONG);
      onSuccess?.();
      onClose();
    } catch {
      ToastAndroid.show(error || 'Failed to sign 90-day agreement', ToastAndroid.LONG);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNavigateToFssaiScreen = () => {
    onClose();
    if (navigation) {
      navigation.navigate('Documents', { step: 'fssai', fromAgreement: true });
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={isLocked ? () => {} : onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Icon
                name={isLocked ? 'lock' : 'assignment'}
                size={24}
                color={isLocked ? '#DC2626' : '#7C3AED'}
              />
              <Text style={styles.headerTitle}>
                {isLocked ? '🔒 Account Compliance Locked' : '90-Day FSSAI Undertaking'}
              </Text>
            </View>
            {!isLocked && (
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Icon name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            )}
          </View>

          {/* Subtitle / Status note */}
          {status.isWarning ? (
            <View style={styles.warningBox}>
              <Icon name="warning" size={20} color="#DC2626" />
              <Text style={styles.warningBoxText}>
                {isMaxCycleReached
                  ? 'Maximum 3 agreement cycles (270 days) completed! You cannot sign another agreement. Please fill your permanent FSSAI license to unlock the app.'
                  : `Your 90-day period (Cycle ${currentCycle || 1}) has expired. Please sign agreement for Cycle ${currentCycle + 1} of 3, or fill your permanent FSSAI license to unlock the app.`}
              </Text>
            </View>
          ) : (
            <Text style={styles.subtitle}>
              Sign a 90-day undertaking agreement to bring your FSSAI License or Registration Number within 90 days.
            </Text>
          )}

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Primary Action 1: Fill / Upload Permanent License */}
            <View style={styles.licenseActionCard}>
              <View style={styles.licenseActionHeader}>
                <Icon name="verified" size={22} color="#059669" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.licenseActionTitle}>
                    Have Your FSSAI License?
                  </Text>
                  <Text style={styles.licenseActionSubtitle}>
                    Upload your permanent 14-digit FSSAI license to unlock your account and permanently stop the 90-day cycle.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.fillLicenseBtn}
                onPress={handleNavigateToFssaiScreen}
                activeOpacity={0.8}
              >
                <Icon name="edit-document" size={18} color="#FFFFFF" />
                <Text style={styles.fillLicenseBtnText}>
                  Fill Permanent License
                </Text>
              </TouchableOpacity>
            </View>

            {/* Divider */}
            {!isMaxCycleReached && (
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR SIGN UNDERTAKING</Text>
                <View style={styles.dividerLine} />
              </View>
            )}

            {/* If Max Cycles reached, show warning card instead of agreement */}
            {isMaxCycleReached ? (
              <View style={styles.maxCyclesCard}>
                <Icon name="error-outline" size={28} color="#DC2626" />
                <Text style={styles.maxCyclesTitle}>
                  Maximum Agreement Limit Reached
                </Text>
                <Text style={styles.maxCyclesText}>
                  You have already used all 3 undertaking cycles (270 days). Under food safety regulations, no further extension can be granted. Please fill your permanent FSSAI License using the button above to continue using the app.
                </Text>
              </View>
            ) : (
              /* Agreement Terms Box */
              <View style={styles.agreementBox}>
                <View style={styles.cycleBadge}>
                  <Icon name="verified" size={15} color="#7C3AED" />
                  <Text style={styles.cycleBadgeText}>
                    Undertaking Cycle {currentCycle + 1} of 3
                  </Text>
                </View>

                <Text style={styles.agreementHeading}>
                  Official Declaration & Undertaking
                </Text>
                <Text style={styles.agreementParagraph}>
                  I, the Vendor / Outlet Partner, solemnly declare and undertake that:
                </Text>

                <View style={styles.pointRow}>
                  <Text style={styles.pointNumber}>1.</Text>
                  <Text style={styles.pointText}>
                    My food business does not currently possess an active FSSAI License or Registration Number.
                  </Text>
                </View>

                <View style={styles.pointRow}>
                  <Text style={styles.pointNumber}>2.</Text>
                  <Text style={styles.pointText}>
                    I undertake to apply for and bring/upload a valid FSSAI License or Registration Number within 90 days.
                  </Text>
                </View>

                <View style={styles.pointRow}>
                  <Text style={styles.pointNumber}>3.</Text>
                  <Text style={styles.pointText}>
                    This undertaking can be renewed for a maximum of 3 cycles (total 270 days). Cycle {currentCycle + 1} of 3 is being signed.
                  </Text>
                </View>

                <View style={styles.pointRow}>
                  <Text style={styles.pointNumber}>4.</Text>
                  <Text style={styles.pointText}>
                    Once I bring and verify my permanent FSSAI License, this 90-day agreement cycle will stop permanently.
                  </Text>
                </View>

                <View style={styles.deadlineBadge}>
                  <Icon name="schedule" size={16} color="#B45309" />
                  <Text style={styles.deadlineNumber}>
                    Validity: 90 Days (Cycle {currentCycle + 1} of 3)
                  </Text>
                </View>

                {/* Checkbox */}
                <TouchableOpacity
                  style={styles.checkboxRow}
                  activeOpacity={0.8}
                  onPress={() => setAgreed(prev => !prev)}
                >
                  <View style={[styles.checkbox, agreed && styles.checkboxActive]}>
                    {agreed && <Icon name="check" size={16} color="#FFFFFF" />}
                  </View>
                  <Text style={styles.checkboxLabel}>
                    I accept and digitally sign this 90-day FSSAI undertaking agreement.
                  </Text>
                </TouchableOpacity>

                {/* Sign Agreement Button */}
                <TouchableOpacity
                  style={[
                    styles.signAgreementBtn,
                    (!agreed || isSubmitting || loading) && styles.signAgreementBtnDisabled,
                  ]}
                  onPress={handleSignAgreement}
                  disabled={!agreed || isSubmitting || loading}
                  activeOpacity={0.8}
                >
                  {isSubmitting || loading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Icon name="draw" size={18} color="#FFFFFF" />
                      <Text style={styles.signAgreementBtnText}>
                        Sign 90-Day Agreement & Continue
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#111827',
  },
  closeBtn: {
    padding: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#6B7280',
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 4,
    lineHeight: 18,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    marginHorizontal: 20,
    marginTop: 12,
    padding: 12,
    gap: 10,
  },
  warningBoxText: {
    flex: 1,
    fontSize: 13,
    color: '#991B1B',
    lineHeight: 18,
    fontWeight: '600',
  },
  scrollBody: {
    marginTop: 8,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  // License action card
  licenseActionCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    borderRadius: 16,
    padding: 16,
    marginTop: 10,
  },
  licenseActionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  licenseActionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#065F46',
  },
  licenseActionSubtitle: {
    fontSize: 12,
    color: '#047857',
    marginTop: 3,
    lineHeight: 17,
  },
  fillLicenseBtn: {
    backgroundColor: '#059669',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  fillLicenseBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  dividerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9CA3AF',
    marginHorizontal: 12,
    letterSpacing: 0.5,
  },
  maxCyclesCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#EF4444',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginTop: 10,
  },
  maxCyclesTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#B91C1C',
    marginTop: 8,
    marginBottom: 6,
  },
  maxCyclesText: {
    fontSize: 13,
    color: '#7F1D1D',
    textAlign: 'center',
    lineHeight: 19,
  },
  // Agreement box
  agreementBox: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    borderRadius: 16,
    padding: 16,
  },
  cycleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 6,
    marginBottom: 10,
  },
  cycleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6D28D9',
  },
  agreementHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4C1D95',
    marginBottom: 4,
  },
  agreementParagraph: {
    fontSize: 12,
    color: '#5B21B6',
    marginBottom: 10,
    lineHeight: 16,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 6,
  },
  pointNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6D28D9',
    minWidth: 14,
  },
  pointText: {
    flex: 1,
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 17,
  },
  deadlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
    marginTop: 6,
    marginBottom: 14,
  },
  deadlineNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    marginBottom: 14,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#7C3AED',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: '#7C3AED',
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
    lineHeight: 17,
  },
  signAgreementBtn: {
    backgroundColor: '#7C3AED',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    gap: 8,
  },
  signAgreementBtnDisabled: {
    backgroundColor: '#C4B5FD',
  },
  signAgreementBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

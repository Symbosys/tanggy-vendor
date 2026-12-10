import { useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    RefreshControl,
    StatusBar,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import Error from '../../components/ui/error/Error';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import { useAuth } from '../../context/AuthContext';
import { useVendorDocumentStore, getFssaiComplianceStatus } from '../../api/hooks/document';
import { FssaiComplianceModal } from '../../components/fssai/FssaiComplianceModal';

// Import from module
import { EVENT_TYPES } from '../../constants/event.constant';
import {
    HomeHeader,
    OfflineView,
    OrderCard,
    OrderDetailModal,
    OrderTabs,
    StoreStatus,
    styles,
    TodaySummary,
    useHome
} from '../../module/tabs/home';
import { handleNewOrder } from '../../socket/handlers/order.handler';
import { wsService } from '../../socket/websocket.service';
import { BroadcastStatus } from '../../types/order.types';
import { CalculateDistance } from '../../utils/utils';

const FssaiWarningBanner = ({
    status,
    onPress,
}: {
    status: ReturnType<typeof getFssaiComplianceStatus>;
    onPress: () => void;
}) => {
    if (!status.isWarning && !(status.isCompliant && status.daysRemaining <= 15 && status.type !== 'PERMANENT_LICENSE' && status.type !== 'NONE')) {
        return null;
    }

    const isWarning = status.isWarning;
    const isRegistration = status.type === 'REGISTRATION_NUMBER';

    const title = isWarning
        ? isRegistration
            ? '⚠️ FSSAI Permanent License Required'
            : '⚠️ 90-Day Agreement Expired'
        : isRegistration
            ? '⏱ FSSAI Permanent License Due Soon'
            : '⏱ 90-Day Agreement Expiring Soon';

    const desc = isWarning
        ? isRegistration
            ? 'Your 90-day temporary registration has expired. Please fill your permanent FSSAI license to keep selling smoothly.'
            : `Your 90-day undertaking (Cycle ${status.cycle}) has expired. Please sign the agreement for the next 90 days or upload your license.`
        : isRegistration
            ? `${status.daysRemaining} days remaining to upload your permanent FSSAI license.`
            : `${status.daysRemaining} days remaining on your 90-day agreement (Cycle ${status.cycle}).`;

    const buttonLabel = isWarning
        ? isRegistration
            ? 'Fill Permanent License'
            : 'Sign for Next 90 Days'
        : 'Update / View';

    return (
        <View
            style={{
                backgroundColor: isWarning ? '#FEF2F2' : '#FFFBEB',
                borderColor: isWarning ? '#EF4444' : '#F59E0B',
                borderWidth: 1.5,
                borderRadius: 16,
                padding: 14,
                marginHorizontal: 16,
                marginTop: 12,
                marginBottom: 8,
                shadowColor: isWarning ? '#EF4444' : '#F59E0B',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.15,
                shadowRadius: 4,
                elevation: 3,
            }}
        >
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <Icon
                    name={isWarning ? 'error' : 'schedule'}
                    size={20}
                    color={isWarning ? '#DC2626' : '#D97706'}
                    style={{ marginRight: 8 }}
                />
                <Text
                    style={{
                        fontSize: 14,
                        fontWeight: 'bold',
                        color: isWarning ? '#991B1B' : '#92400E',
                        flex: 1,
                    }}
                >
                    {title}
                </Text>
            </View>
            <Text
                style={{
                    fontSize: 12,
                    color: isWarning ? '#7F1D1D' : '#78350F',
                    lineHeight: 18,
                    marginBottom: 10,
                }}
            >
                {desc}
            </Text>
            <TouchableOpacity
                onPress={onPress}
                activeOpacity={0.8}
                style={{
                    backgroundColor: isWarning ? '#DC2626' : '#D97706',
                    paddingVertical: 9,
                    paddingHorizontal: 14,
                    borderRadius: 10,
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                }}
            >
                <Icon name="assignment" size={15} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                    {buttonLabel}
                </Text>
            </TouchableOpacity>
        </View>
    );
};

const VendorDashboard = ({ navigation }: AppNavigation) => {
    const queryClient = useQueryClient();
    const { vendorId } = useAuth();
    const { document, fetchDocument } = useVendorDocumentStore();
    const [isFssaiModalOpen, setIsFssaiModalOpen] = useState(false);

    useEffect(() => {
        if (vendorId) {
            fetchDocument(vendorId);
        }
    }, [vendorId, fetchDocument]);

    const fssaiStatus = getFssaiComplianceStatus(document);

    const {
        storeOpen,
        activeTab,
        setActiveTab,
        modalVisible,
        setModalVisible,
        selectedOrder,
        setSelectedOrder,
        tabs,
        broadcasts,
        isLoading,
        isFetching,
        isFetchingNextPage,
        error,
        handleOrderPress,
        handleEndReached,
        handleOrderAction,
        handleToggleStore,
        handleRefresh,
        refetchBroadcasts,
        refetchVendor,
        vendor
    } = useHome();

    useEffect(() => {
        const handler = (msg: any) => {
            const newBroadcast = handleNewOrder(queryClient, msg);
            if (newBroadcast) {
                // Ensure we open the modal with the new state
                setModalVisible(true);
            }
        };
        wsService.on(EVENT_TYPES.NEW_ORDER, handler);
        return () => wsService.off(EVENT_TYPES.NEW_ORDER, handler);
    }, [queryClient, setModalVisible]);

    const pendingOrders = broadcasts.filter(b => b.status === BroadcastStatus.PENDING);

    const renderEmptyComponent = useCallback(() => {
        if (isLoading) {
            return (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 100 }}>
                    <ActivityIndicator size="large" color={COLORS.primary} />
                </View>
            );
        }
        return (
            <View style={styles.emptyContainer}>
                <View style={styles.emptyIconWrap}>
                    <Icon name="shopping-basket" size={50} color={COLORS.primary} />
                </View>
                <Text style={styles.emptyTitle}>No Orders Found</Text>
                <Text style={styles.emptySubtitle}>We couldn't find any orders for this category today. Stay tuned!</Text>
            </View>
        );
    }, [isLoading]);

    if (error) {
        return (
            <Error error={error} onRefresh={() => {
                refetchBroadcasts();
                refetchVendor();
            }} />
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
            {!storeOpen ? (
                <>
                    <FssaiWarningBanner
                        status={fssaiStatus}
                        onPress={() => setIsFssaiModalOpen(true)}
                    />
                    <OfflineView onGoOnline={() => {
                        if (fssaiStatus.isWarning) {
                            setIsFssaiModalOpen(true);
                            return;
                        }
                        handleToggleStore();
                    }} />
                </>
            ) : (
                <>
                    <HomeHeader navigation={navigation} />
                    <FssaiWarningBanner
                        status={fssaiStatus}
                        onPress={() => setIsFssaiModalOpen(true)}
                    />

                    <FlatList
                        data={Array.from(new Map(broadcasts.map(b => [b.id, b])).values())}
                        renderItem={({ item }) => {
                            const addressCoords = item.order.address
                                ? { latitude: item.order.address.latitude, longitude: item.order.address.longitude }
                                : null;
                            const vendorCoords = vendor
                                ? { latitude: vendor.latitude, longitude: vendor.longitude }
                                : null;
                            const distance = (vendorCoords && addressCoords)
                                ? CalculateDistance(vendorCoords, addressCoords)
                                : undefined;

                            return (
                                <OrderCard
                                    item={item}
                                    onPress={handleOrderPress}
                                    onAction={handleOrderAction}
                                    distance={distance}
                                />
                            );
                        }}
                        keyExtractor={(item) => item.id}
                        onEndReached={handleEndReached}
                        onEndReachedThreshold={0.01}
                        style={{ flex: 1 }}
                        contentContainerStyle={styles.content}
                        ListHeaderComponent={
                            <View>
                                <StoreStatus storeOpen={storeOpen} onToggle={() => {
                                    if (fssaiStatus.isWarning) {
                                        setIsFssaiModalOpen(true);
                                        return;
                                    }
                                    handleToggleStore();
                                }} />
                                <TodaySummary />
                                <OrderTabs
                                    tabs={tabs}
                                    activeTab={activeTab}
                                    onTabPress={setActiveTab}
                                />
                            </View>
                        }
                        ListEmptyComponent={renderEmptyComponent}
                        ListFooterComponent={
                            <View>
                                {isFetchingNextPage && <ActivityIndicator size="small" color={COLORS.primary} style={{ padding: 20 }} />}
                                <View style={{ height: 80 }} />
                            </View>
                        }
                        refreshControl={
                            <RefreshControl
                                refreshing={isFetching && !isFetchingNextPage}
                                onRefresh={handleRefresh}
                                colors={[COLORS.primary]}
                                tintColor={COLORS.primary}
                            />
                        }
                    />
                </>
            )}

            {modalVisible && (pendingOrders.length > 0 || selectedOrder) && (
                <OrderDetailModal
                    orders={pendingOrders.length > 0 ? pendingOrders : (selectedOrder ? [selectedOrder] : [])}
                    visible={modalVisible}
                    onClose={() => {
                        setModalVisible(false);
                        setSelectedOrder(null);
                    }}
                />
            )}

            <FssaiComplianceModal
                visible={isFssaiModalOpen || fssaiStatus.isWarning}
                isLocked={fssaiStatus.isWarning}
                navigation={navigation}
                onClose={() => {
                    if (!fssaiStatus.isWarning) {
                        setIsFssaiModalOpen(false);
                    }
                }}
                onSuccess={() => {
                    setIsFssaiModalOpen(false);
                    if (vendorId) {
                        fetchDocument(vendorId);
                    }
                }}
                document={document}
            />
        </View>
    );
};

export default VendorDashboard;

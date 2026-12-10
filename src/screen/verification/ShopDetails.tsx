import { AxiosError } from 'axios';
import { City, ICity, IState, State } from 'country-state-city';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Keyboard,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import LinearGradient from 'react-native-linear-gradient';
import Video, { VideoRef, ResizeMode, ViewType } from 'react-native-video';
import { LoadingOverlay as Loader } from '../../components/loader/Loading';
import { useAuth } from '../../context/AuthContext';
import { useVendorById, useVerifyShopDetailsMutation } from '../../hooks/useVendorQueries';
import { COLORS } from '../../theme/color';
import { AppNavigation } from '../../types/types';
import { useIsFocused } from '@react-navigation/native';
import {
  checkLocationPermission,
  getCurrentLocation,
  requestLocationPermission,
  turnOnLocation,
} from '../../utils/permissions/location';
import { ErrorMessage } from '../../utils/utils';

const locationVideo = require('../../assets/video/location.mp4');
const videoStudioBg = require('../../assets/image/video_studio_bg.jpg');

const { height, width } = Dimensions.get('window');
const OLA_API_KEY = 'AbLgb9uuCk5EsknyN9nd1hol4dk85ehUH7izgU1e';

interface Prediction {
  description: string;
  place_id: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
}

interface PlaceDetails {
  name: string;
  formatted_address: string;
  geometry: {
    location: {
      lat: number;
      lng: number;
    };
  };
}

const get10DigitPhone = (phone?: string | null): string => {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

const extractPincode = (address?: string | null): string => {
  if (!address) return '';
  const match = String(address).match(/\b\d{6}\b/);
  return match ? match[0] : '';
};

function AddAddress({ navigation }: AppNavigation) {
  const { vendorId } = useAuth();
  const { data: vendor } = useVendorById();
  const isFocused = useIsFocused();
  const { mutateAsync } = useVerifyShopDetailsMutation(vendorId!);
  const isShopDetailsFixed = false; // Allow editing even if previously filled

  const [showBottomSheet, setShowBottomSheet] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [completeAddress, setCompleteAddress] = useState(
    vendor?.completeAddress || vendor?.mainAddress || '',
  );
  const [floor, setFloor] = useState(vendor?.floor || '');
  const [pincode, setPincode] = useState(
    vendor?.pincode ||
      extractPincode(vendor?.completeAddress) ||
      extractPincode(vendor?.mainAddress) ||
      '',
  );
  const [shopName, setShopName] = useState(
    vendor?.shopName || vendor?.companyName || vendor?.ownerName || '',
  );
  const [contactNumber, setContactNumber] = useState(
    get10DigitPhone(
      vendor?.contactNumber ||
        vendor?.mobile ||
        vendor?.ownerMobile ||
        vendor?.vendorOwner?.mobile,
    ),
  );
  const [hasLocationPermission, setHasLocationPermission] =
    useState<boolean>(false);
  const [selectedCoords, setSelectedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(
    vendor?.latitude && vendor?.longitude
      ? {
          latitude: Number(vendor.latitude),
          longitude: Number(vendor.longitude),
        }
      : null,
  );
  const [currentAddress, setCurrentAddress] = useState(
    vendor?.mainAddress || vendor?.completeAddress || '',
  );
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [addressLoading, setAddressLoading] = useState(false);
  const [mapHeight, setMapHeight] = useState(0);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Video State for Location Guide
  const videoRef = useRef<VideoRef>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoBuffering, setIsVideoBuffering] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(10);
  const [isVideoVisible, setIsVideoVisible] = useState<boolean>(true);

  // Pause video when modals open or screen is blurred
  useEffect(() => {
    if (showBottomSheet || showSearchModal || !isFocused) {
      setIsPaused(true);
    }
  }, [showBottomSheet, showSearchModal, isFocused]);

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

  // Autocomplete states
  const [searchText, setSearchText] = useState('');
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [showResults, setShowResults] = useState(false);

  // ── State / City / Area picker states ───────────────────────────────
  const [selectedState, setSelectedState] = useState<IState | null>(null);
  const [selectedCity, setSelectedCity] = useState<ICity | null>(null);
  const [areaName, setAreaName] = useState(
    vendor?.areaName || vendor?.vendorWorkLocations?.area?.name || '',
  );
  const [showStatePicker, setShowStatePicker] = useState(false);
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [stateSearchText, setStateSearchText] = useState('');
  const [citySearchText, setCitySearchText] = useState('');

  // Pre-computed lists
  const allStates = State.getStatesOfCountry('IN');
  const citiesOfState = selectedState
    ? City.getCitiesOfState('IN', selectedState.isoCode)
    : [];

  const mapRef = useRef<MapView>(null);
  const hasEditedAddressRef = useRef(Boolean(vendor?.completeAddress || vendor?.mainAddress));
  const hasEditedPincodeRef = useRef(
    Boolean(
      vendor?.pincode ||
        extractPincode(vendor?.completeAddress) ||
        extractPincode(vendor?.mainAddress),
    ),
  );

  // ── Helper: extract area name from address ──────────────────────────
  const extractAreaName = (address: string): string => {
    // First segment before comma is usually the locality/area
    const parts = address.split(',').map(p => p.trim());
    return parts[0] || 'Unknown Area';
  };

  const syncAddressFieldsFromLocation = (address: string) => {
    if (!address || address === 'Unknown location') return;
    if (!hasEditedAddressRef.current) {
      setCompleteAddress(address);
    }
    if (!hasEditedPincodeRef.current) {
      const detectedPin = extractPincode(address);
      if (detectedPin) {
        setPincode(detectedPin);
      }
    }
  };
  
  // Get address from Ola Maps Reverse Geocoding
  const getAddressFromCoords = async (lat: number, lng: number): Promise<string> => {
    try {
      const response = await fetch(
        `https://api.olamaps.io/places/v1/reverse-geocode?latlng=${lat},${lng}&api_key=${OLA_API_KEY}`
      );
      const data = await response.json();
      console.log("ola map response", data)
      if (data && data.status === 'ok' && data.results && data.results.length > 0) {
        return data.results[0].formatted_address || 'Unknown location';
      }
      return 'Unknown location';
    } catch (error) {
      console.error('Reverse geocoding error:', error);
      return 'Unknown location';
    }
  };

  const handleSearchPress = () => {
    setShowSearchModal(true);
  };
  const handleAddDetailsPress = () => {
    setShowBottomSheet(true);
  };
  const handleChangePress = () => {
    setShowBottomSheet(true);
  };
  const closeBottomSheet = () => {
    setShowBottomSheet(false);
  };
  const closeSearchModal = () => {
    setShowSearchModal(false);
    setSearchText('');
    setPredictions([]);
    setShowResults(false);
  };

  const handleLocationPermission = async () => {
    const granted = await requestLocationPermission();
    setHasLocationPermission(granted);
    if (granted) {
      const location = await getCurrentLocation();
      if (location) {
        setSelectedCoords(location);
        const address = await getAddressFromCoords(
          location.latitude,
          location.longitude,
        );
        setCurrentAddress(address);
        setAreaName(extractAreaName(address));
        syncAddressFieldsFromLocation(address);
        mapRef.current?.animateToRegion(
          {
            latitude: location.latitude,
            longitude: location.longitude,
            latitudeDelta: initialRegion.latitudeDelta,
            longitudeDelta: initialRegion.longitudeDelta,
          },
          1000,
        );
      } else {
        ToastAndroid.show('Could not fetch location', ToastAndroid.LONG);
      }
    }
  };

  const handleTurnOnLocation = async () => {
    try {
      setLoadingLocation(true);
      if (hasLocationPermission) {
        await turnOnLocation();
        const location = await getCurrentLocation();
        if (location) {
          setSelectedCoords(location);
          const address = await getAddressFromCoords(
            location.latitude,
            location.longitude,
          );
          setCurrentAddress(address);
          setAreaName(extractAreaName(address));
          syncAddressFieldsFromLocation(address);
          mapRef.current?.animateToRegion(
            {
              latitude: location.latitude,
              longitude: location.longitude,
              latitudeDelta: initialRegion.latitudeDelta,
              longitudeDelta: initialRegion.longitudeDelta,
            },
            1000,
          );
        } else {
          ToastAndroid.show('Could not fetch location', ToastAndroid.LONG);
        }
      } else {
        await handleLocationPermission();
      }
    } catch (error) {
    } finally {
      setLoadingLocation(false);
    }
  };

  // Debounced search for autocomplete
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchText.length > 2) {
        searchPlaces(searchText);
      } else {
        setPredictions([]);
        setShowResults(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [searchText]);

  const searchPlaces = async (text: string) => {
    setLoadingSearch(true);
    try {
      const response = await fetch(
        `https://api.olamaps.io/places/v1/autocomplete?input=${encodeURIComponent(
          text,
        )}&api_key=${OLA_API_KEY}&language=en`,
      );
      const apiResponse = await response.json();
      console.log("ola map response", apiResponse)
      const apiData = apiResponse.data || apiResponse;
      if (apiData && apiData.status === 'ok') {
        let preds = apiData.predictions || [];
        if (preds.length > 10) {
          preds = preds.slice(0, 10);
        }
        setPredictions(preds);
        setShowResults(true);
      } else {
        console.error('Error:', apiData?.status || 'Unknown error');
        setPredictions([]);
        setShowResults(false);
      }
    } catch (error) {
      console.error('Fetch error:', error);
      setPredictions([]);
      setShowResults(false);
    } finally {
      setLoadingSearch(false);
    }
  };

  const getPlaceDetails = async (placeId: string) => {
    try {
      const response = await fetch(
        `https://api.olamaps.io/places/v1/details?place_id=${placeId}&api_key=${OLA_API_KEY}`,
      );
      const apiResponse = await response.json();
      console.log("ola map response", apiResponse)
      const apiData = apiResponse.data || apiResponse;
      if (apiData && apiData.status === 'ok') {
        const details: PlaceDetails = apiData.result;
        return details;
      } else {
        console.error('Details API error:', apiData?.status || 'Unknown error');
      }
    } catch (error) {
      console.error('Details fetch error:', error);
    }
    return null;
  };

  const handleSelectPlace = async (prediction: Prediction) => {
    setSearchText(prediction.structured_formatting.main_text);
    setShowResults(false);
    setPredictions([]);
    Keyboard.dismiss();
    setLoadingLocation(true);
    const details = await getPlaceDetails(prediction.place_id);
    if (details) {
      const newCoords = {
        latitude: details.geometry.location.lat,
        longitude: details.geometry.location.lng,
      };
      setSelectedCoords(newCoords);
      setCurrentAddress(details.formatted_address);
      setAreaName(extractAreaName(details.formatted_address));
      syncAddressFieldsFromLocation(details.formatted_address);
      mapRef.current?.animateToRegion(
        {
          latitude: newCoords.latitude,
          longitude: newCoords.longitude,
          latitudeDelta: initialRegion.latitudeDelta,
          longitudeDelta: initialRegion.longitudeDelta,
        },
        1000,
      );
    }
    setLoadingLocation(false);
    closeSearchModal();
  };

  const renderPrediction = ({ item }: { item: Prediction }) => (
    <TouchableOpacity
      style={styles.predictionItem}
      onPress={() => handleSelectPlace(item)}>
      <Text style={styles.mainText}>{item.structured_formatting.main_text}</Text>
      <Text style={styles.secondaryText}>
        {item.structured_formatting.secondary_text}
      </Text>
    </TouchableOpacity>
  );

  // ✅ Check permission and enable location on mount
  useEffect(() => {
    const initLocationSetup = async () => {
      setLoadingLocation(true);
      try {
        const granted = await checkLocationPermission();
        setHasLocationPermission(granted ?? false);
        if (granted) {
          // turn on GPS if not enabled
          await turnOnLocation();
          // then get coordinates
          const location = await getCurrentLocation();
          if (location) {
            setSelectedCoords(prev => prev ?? location);
            if (!vendor?.latitude && !vendor?.longitude) {
              const address = await getAddressFromCoords(
                location.latitude,
                location.longitude,
              );
              setCurrentAddress(prev => (prev && prev.trim() ? prev : address));
              setAreaName(prev =>
                prev && prev.trim() ? prev : extractAreaName(address),
              );
              syncAddressFieldsFromLocation(address);
              mapRef.current?.animateToRegion(
                {
                  latitude: location.latitude,
                  longitude: location.longitude,
                  latitudeDelta: initialRegion.latitudeDelta,
                  longitudeDelta: initialRegion.longitudeDelta,
                },
                1000,
              );
            }
          } else {
            ToastAndroid.show('Could not fetch location', ToastAndroid.LONG);
          }
        } else {
          const newGranted = await requestLocationPermission();
          setHasLocationPermission(newGranted);
          if (newGranted) {
            const location = await getCurrentLocation();
            if (location) {
              setSelectedCoords(prev => prev ?? location);
              if (!vendor?.latitude && !vendor?.longitude) {
                const address = await getAddressFromCoords(
                  location.latitude,
                  location.longitude,
                );
                setCurrentAddress(prev => (prev && prev.trim() ? prev : address));
                setAreaName(prev =>
                  prev && prev.trim() ? prev : extractAreaName(address),
                );
                syncAddressFieldsFromLocation(address);
                mapRef.current?.animateToRegion(
                  {
                    latitude: location.latitude,
                    longitude: location.longitude,
                    latitudeDelta: initialRegion.latitudeDelta,
                    longitudeDelta: initialRegion.longitudeDelta,
                  },
                  1000,
                );
              }
            } else {
              ToastAndroid.show('Could not fetch location', ToastAndroid.LONG);
            }
          }
        }
      } catch (error) {
      } finally {
        setLoadingLocation(false);
      }
    };
    initLocationSetup();
  }, []); // ✅ run once on mount

  useEffect(() => {
    const updateAddress = async () => {
      if (selectedCoords) {
        setAddressLoading(true);
        try {
          const address = await getAddressFromCoords(
            selectedCoords.latitude,
            selectedCoords.longitude,
          );
          setCurrentAddress(address);
          setAreaName(extractAreaName(address));
          syncAddressFieldsFromLocation(address);
        } catch (error) {
          console.error('Address update error:', error);
        } finally {
          setAddressLoading(false);
        }
      }
    };
    updateAddress();
  }, [selectedCoords]);

  const onRegionChangeComplete = (region: Region) => {
    setSelectedCoords({
      latitude: region.latitude,
      longitude: region.longitude,
    });
  };

  // Prefill form with vendor data
  useEffect(() => {
    if (vendor) {
      setShopName(prev => {
        if (prev && prev.trim().length > 0) return prev;
        return vendor.shopName || vendor.companyName || vendor.ownerName || '';
      });

      setContactNumber(prev => {
        if (prev && prev.trim().length > 0) return prev;
        const raw =
          vendor.contactNumber ||
          vendor.mobile ||
          vendor.ownerMobile ||
          vendor.vendorOwner?.mobile;
        return get10DigitPhone(raw);
      });

      if (vendor.completeAddress || vendor.mainAddress) {
        hasEditedAddressRef.current = true;
      }
      setCompleteAddress(prev => {
        if (prev && prev.trim().length > 0) return prev;
        return vendor.completeAddress || vendor.mainAddress || '';
      });

      setFloor(prev =>
        prev && prev.trim().length > 0 ? prev : vendor.floor || '',
      );

      if (
        vendor.pincode ||
        extractPincode(vendor.completeAddress) ||
        extractPincode(vendor.mainAddress)
      ) {
        hasEditedPincodeRef.current = true;
      }
      setPincode(prev => {
        if (prev && prev.trim().length > 0) return prev;
        return (
          vendor.pincode ||
          extractPincode(vendor.completeAddress) ||
          extractPincode(vendor.mainAddress) ||
          ''
        );
      });

      // Prefill coordinates if available
      if (vendor.latitude && vendor.longitude) {
        const lat = Number(vendor.latitude);
        const lng = Number(vendor.longitude);
        if (!isNaN(lat) && !isNaN(lng)) {
          setSelectedCoords(prev => prev ?? { latitude: lat, longitude: lng });
          mapRef.current?.animateToRegion(
            {
              latitude: lat,
              longitude: lng,
              latitudeDelta: initialRegion.latitudeDelta,
              longitudeDelta: initialRegion.longitudeDelta,
            },
            1000,
          );
        }
      }
      if (vendor.mainAddress || vendor.completeAddress) {
        setCurrentAddress(prev =>
          prev && prev.trim().length > 0
            ? prev
            : vendor.mainAddress || vendor.completeAddress || '',
        );
      }
      if (vendor.areaName || vendor.vendorWorkLocations?.area?.name) {
        setAreaName(prev =>
          prev && prev.trim().length > 0
            ? prev
            : vendor.areaName || vendor.vendorWorkLocations?.area?.name || '',
        );
      }
    }
  }, [vendor]);

  // ── Filtered lists for picker search ────────────────────────────────
  const filteredStates = stateSearchText
    ? allStates.filter(s =>
      s.name.toLowerCase().includes(stateSearchText.toLowerCase())
    )
    : allStates;

  const filteredCities = citySearchText
    ? citiesOfState.filter(c =>
      c.name.toLowerCase().includes(citySearchText.toLowerCase())
    )
    : citiesOfState;

  const isFormValid =
    shopName.trim().length > 0 &&
    contactNumber.trim().length >= 10 &&
    completeAddress.trim().length > 0 &&
    pincode.trim().length > 0 &&
    currentAddress.trim().length > 0 &&
    selectedState !== null &&
    selectedCity !== null &&
    areaName.trim().length > 0;

  return (
    <View style={styles.container}>
      {hasLocationPermission ? null : (
        <View
          style={{
            backgroundColor: COLORS.highlight,
            padding: 10,
            alignItems: 'center',
          }}>
          <Text style={{ color: COLORS.textPrimary, fontWeight: '500' }}>
            Location permission is required to use this feature.
          </Text>
        </View>
      )}

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Confirm delivery location</Text>
        </View>
      </View>
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <TouchableOpacity style={styles.searchBar} onPress={handleSearchPress}>
          <Text style={styles.searchIcon}>🔍</Text>
          <Text style={styles.searchPlaceholder}>
            Search for area, street name...
          </Text>
        </TouchableOpacity>
      </View>

      {/* Location Video Guide */}
      <View style={styles.videoSectionWrapper}>
        <View style={styles.videoHeaderBar}>
          <View style={styles.videoHeaderLeft}>
            <Icon name="play-circle-outline" size={18} color="#8719C6" />
            <Text style={styles.videoHeaderTitle}>Location Guide</Text>
            <View style={styles.videoDurationPill}>
              <Text style={styles.videoDurationPillText}>10s</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.videoToggleBtn}
            onPress={() => setIsVideoVisible(prev => !prev)}
            activeOpacity={0.7}
          >
            <Text style={styles.videoToggleBtnText}>
              {isVideoVisible ? 'Hide Guide' : 'Watch Guide'}
            </Text>
            <Icon
              name={isVideoVisible ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
              size={18}
              color="#8719C6"
            />
          </TouchableOpacity>
        </View>

        {isVideoVisible && (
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
                source={locationVideo}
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
                  console.log('location.mp4 playback error:', err);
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
                {formatDisplayTime(currentTime)} / {formatTime(duration || 10)}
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
        )}
      </View>
      {/* Map Container with Fixed Marker */}
      <View
        style={{ flex: 1, position: 'relative' }}
        onLayout={event => setMapHeight(event.nativeEvent.layout.height)}>
        {isFocused && (
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={selectedCoords ? {
              ...selectedCoords,
              latitudeDelta: initialRegion.latitudeDelta,
              longitudeDelta: initialRegion.longitudeDelta,
            } : initialRegion}
            onRegionChangeComplete={onRegionChangeComplete}
            showsUserLocation={false}
            showsMyLocationButton={false}
          />
        )}
        <View style={[styles.markerFixed, { top: mapHeight / 2 - (isFocused ? 70 : 0) }]}>
          <Image
            source={require('../../assets/map/marker.png')}
            style={{ height: 100, width: 40 }}
          />
        </View>
      </View>
      {/* Use Current Location Button */}
      <View style={styles.currentLocationContainer}>
        <TouchableOpacity
          style={[
            styles.currentLocationButton,
            loadingLocation && styles.currentLocationButtonDisabled,
          ]}
          onPress={handleTurnOnLocation}
          disabled={loadingLocation}>
          <Text style={styles.locationIcon}>📍</Text>
          <Text style={styles.currentLocationText}>
            {loadingLocation ? 'Locating...' : 'Use current location'}
          </Text>
        </TouchableOpacity>
      </View>
      {/* Delivery Address Info */}
      <View style={styles.deliveryInfo}>
        <Text style={styles.deliveryLabel}>DELIVERING YOUR ORDER TO</Text>
        <View style={styles.addressContainer}>
          <Text style={styles.locationPin}>📍</Text>
          <View style={styles.addressTextContainer}>
            {addressLoading ? (
              <Text style={styles.addressTitle}>Loading...</Text>
            ) : (
              <>
                <Text
                  style={styles.addressTitle}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {currentAddress.split(',')[0] || 'Unknown'}
                </Text>
                <Text
                  style={styles.addressSubtitle}
                  numberOfLines={2}
                  ellipsizeMode="tail"
                >
                  {currentAddress.split(',').slice(1).join(', ') || ''}
                </Text>
              </>
            )}
          </View>
          <TouchableOpacity>
            <Text style={styles.changeText} onPress={handleChangePress}>
              CHANGE
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      {/* Add More Details Button */}
      <TouchableOpacity
        style={styles.addDetailsButton}
        onPress={handleAddDetailsPress}>
        <Text style={styles.addDetailsText}>Add more address details</Text>
      </TouchableOpacity>

      {/* Bottom Sheet Modal */}
      <Modal
        visible={showBottomSheet}
        transparent={true}
        animationType="slide"
        onRequestClose={closeBottomSheet}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBackground}
            onPress={closeBottomSheet}
          />
          <View style={styles.bottomSheet}>
            {/* Close Button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={closeBottomSheet}>
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
            <ScrollView
              style={styles.bottomSheetContent}
              showsVerticalScrollIndicator={false}>
              <Text style={styles.bottomSheetTitle}>
                {isShopDetailsFixed ? 'Shop Details' : 'Enter complete address'}
              </Text>
              {/* Shop Details */}
              <View style={styles.receiverSection}>
                <Text style={styles.sectionLabel}>
                  Shop details for this address
                </Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Shop Name *"
                  value={shopName}
                  onChangeText={setShopName}
                  placeholderTextColor={COLORS.muted}
                  editable={!isShopDetailsFixed}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Contact Number *"
                  value={contactNumber}
                  onChangeText={setContactNumber}
                  maxLength={10}
                  placeholderTextColor={COLORS.muted}
                  keyboardType="phone-pad"
                  editable={!isShopDetailsFixed}
                />
              </View>
              {/* Current Location Display */}
              <View style={styles.currentAddressSection}>
                <View style={styles.currentAddressContainer}>
                  {addressLoading ? (
                    <Text style={styles.currentAddress}>Loading...</Text>
                  ) : (
                    <Text style={styles.currentAddress}>{currentAddress}</Text>
                  )}
                  {!isShopDetailsFixed && (
                    <TouchableOpacity
                      style={styles.changeButton}
                      onPress={handleChangePress}>
                      <Text style={styles.changeButtonText}>Change</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {!isShopDetailsFixed && (
                  <Text style={styles.mapPinNote}>
                    Updated based on your exact map pin
                  </Text>
                )}
              </View>
              {/* Form Fields */}
              <View style={styles.formSection}>
                <TextInput
                  style={styles.textInput}
                  placeholder="Complete Address *"
                  value={completeAddress}
                  onChangeText={text => {
                    hasEditedAddressRef.current = true;
                    setCompleteAddress(text);
                  }}
                  placeholderTextColor={COLORS.muted}
                  multiline
                  editable={!isShopDetailsFixed}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Floor (Optional)"
                  value={floor}
                  onChangeText={setFloor}
                  placeholderTextColor={COLORS.muted}
                  editable={!isShopDetailsFixed}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Pincode *"
                  value={pincode}
                  onChangeText={text => {
                    hasEditedPincodeRef.current = true;
                    setPincode(text);
                  }}
                  placeholderTextColor={COLORS.muted}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!isShopDetailsFixed}
                />

                {/* ── Area Name (auto-filled from reverse geocode) ── */}
                <TextInput
                  style={styles.textInput}
                  placeholder="Area / Locality Name *"
                  value={areaName}
                  onChangeText={setAreaName}
                  placeholderTextColor={COLORS.muted}
                  editable={!isShopDetailsFixed}
                />

                {/* ── State Picker ── */}
                <TouchableOpacity
                  style={[
                    styles.textInput,
                    styles.pickerButton,
                    isShopDetailsFixed && styles.pickerDisabled,
                  ]}
                  onPress={() => {
                    if (!isShopDetailsFixed) {
                      setStateSearchText('');
                      setShowStatePicker(true);
                    }
                  }}
                  disabled={isShopDetailsFixed}>
                  <Text
                    style={[
                      styles.pickerButtonText,
                      !selectedState && { color: COLORS.muted },
                      isShopDetailsFixed && { color: COLORS.muted },
                    ]}>
                    {selectedState ? selectedState.name : 'Select State *'}
                  </Text>
                  {!isShopDetailsFixed && (
                    <Text style={styles.pickerArrow}>▼</Text>
                  )}
                </TouchableOpacity>

                {/* ── City Picker ── */}
                <TouchableOpacity
                  style={[
                    styles.textInput,
                    styles.pickerButton,
                    (!selectedState || isShopDetailsFixed) && styles.pickerDisabled,
                  ]}
                  onPress={() => {
                    if (!isShopDetailsFixed && selectedState) {
                      setCitySearchText('');
                      setShowCityPicker(true);
                    }
                  }}
                  disabled={!selectedState || isShopDetailsFixed}>
                  <Text
                    style={[
                      styles.pickerButtonText,
                      !selectedCity && { color: COLORS.muted },
                      (!selectedState || isShopDetailsFixed) && { color: COLORS.muted },
                    ]}>
                    {selectedCity
                      ? selectedCity.name
                      : selectedState
                        ? 'Select City *'
                        : 'Select State first'}
                  </Text>
                  {!isShopDetailsFixed && selectedState && (
                    <Text style={styles.pickerArrow}>▼</Text>
                  )}
                </TouchableOpacity>
              </View>
              {/* Confirm / Go Back Button */}
              <TouchableOpacity
                style={[
                  styles.confirmButton,
                  (!isFormValid && !isShopDetailsFixed) && styles.confirmButtonDisabled,
                  formSubmitting && styles.confirmButtonSubmitting,
                ]}
                disabled={(!isFormValid && !isShopDetailsFixed) || formSubmitting}
                onPress={async () => {
                  if (!isFormValid) return;
                  try {
                    setFormSubmitting(true);
                    await mutateAsync({
                      shopName,
                      mainAddress: currentAddress || 'Unknown',
                      completeAddress,
                      contactNumber,
                      floor,
                      pincode,
                      city: selectedCity!.name,
                      state: selectedState!.name,
                      stateCode: selectedState!.isoCode,
                      countryCode: 'IN',
                      areaName,
                      latitude: selectedCoords?.latitude,
                      longitude: selectedCoords?.longitude,
                      status: 'SHOP_IMAGES_NOT_UPLOADED',
                    });
                    if (vendor?.status === 'APPROVED') {
                      navigation.goBack();
                    } else {
                      navigation.navigate('ShopImage');
                    }
                  } catch (error) {
                    ErrorMessage(error as AxiosError | Error);
                  } finally {
                    setFormSubmitting(false);
                  }
                  closeBottomSheet();
                }}>
                <Text
                  style={[
                    styles.confirmButtonText,
                    (!isFormValid && !isShopDetailsFixed) && styles.confirmButtonTextDisabled,
                    formSubmitting && styles.confirmButtonTextSubmitting,
                  ]}>
                  {isShopDetailsFixed ? 'Confirm Address' : (formSubmitting ? 'Submitting...' : 'Confirm Address')}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── State Picker Modal ── */}
      <Modal
        visible={showStatePicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowStatePicker(false)}>
        <View style={styles.searchModalOverlay}>
          <SafeAreaView style={styles.searchModalContainer}>
            <View style={styles.searchModalHeader}>
              <TouchableOpacity
                style={styles.searchModalBackButton}
                onPress={() => setShowStatePicker(false)}>
                <Text style={styles.backArrow}>←</Text>
              </TouchableOpacity>
              <Text style={styles.searchModalTitle}>Select State</Text>
            </View>
            <View style={styles.searchModalInputContainer}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchModalInput}
                placeholder="Search state..."
                placeholderTextColor={COLORS.muted}
                value={stateSearchText}
                onChangeText={setStateSearchText}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <FlatList
              data={filteredStates}
              keyExtractor={item => item.isoCode}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.predictionItem,
                    selectedState?.isoCode === item.isoCode && styles.selectedPickerItem,
                  ]}
                  onPress={() => {
                    setSelectedState(item);
                    setSelectedCity(null); // Reset city when state changes
                    setShowStatePicker(false);
                  }}>
                  <Text style={styles.mainText}>{item.name}</Text>
                  <Text style={styles.secondaryText}>Code: {item.isoCode}</Text>
                </TouchableOpacity>
              )}
              style={styles.resultsList}
              keyboardShouldPersistTaps="handled"
            />
          </SafeAreaView>
        </View>
      </Modal>

      {/* ── City Picker Modal ── */}
      <Modal
        visible={showCityPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowCityPicker(false)}>
        <View style={styles.searchModalOverlay}>
          <SafeAreaView style={styles.searchModalContainer}>
            <View style={styles.searchModalHeader}>
              <TouchableOpacity
                style={styles.searchModalBackButton}
                onPress={() => setShowCityPicker(false)}>
                <Text style={styles.backArrow}>←</Text>
              </TouchableOpacity>
              <Text style={styles.searchModalTitle}>
                Select City in {selectedState?.name || ''}
              </Text>
            </View>
            <View style={styles.searchModalInputContainer}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchModalInput}
                placeholder="Search city..."
                placeholderTextColor={COLORS.muted}
                value={citySearchText}
                onChangeText={setCitySearchText}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <FlatList
              data={filteredCities}
              keyExtractor={(item, index) => `${item.name}-${index}`}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.predictionItem,
                    selectedCity?.name === item.name && styles.selectedPickerItem,
                  ]}
                  onPress={() => {
                    setSelectedCity(item);
                    setShowCityPicker(false);
                  }}>
                  <Text style={styles.mainText}>{item.name}</Text>
                  {item.stateCode && (
                    <Text style={styles.secondaryText}>{selectedState?.name}</Text>
                  )}
                </TouchableOpacity>
              )}
              style={styles.resultsList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={styles.noResults}>
                  <Text style={styles.noResultsText}>No cities found</Text>
                </View>
              }
            />
          </SafeAreaView>
        </View>
      </Modal>

      {/* Google Places Search Modal */}
      <Modal
        visible={showSearchModal}
        transparent={true}
        animationType="slide"
        onRequestClose={closeSearchModal}>
        <View style={styles.searchModalOverlay}>
          <SafeAreaView style={styles.searchModalContainer}>
            {/* Header */}
            <View style={styles.searchModalHeader}>
              <TouchableOpacity
                style={styles.searchModalBackButton}
                onPress={closeSearchModal}>
                <Text style={styles.backArrow}>←</Text>
              </TouchableOpacity>
              <Text style={styles.searchModalTitle}>Search Location</Text>
            </View>
            {/* Search Input */}
            <View style={styles.searchModalInputContainer}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchModalInput}
                placeholder="Search for area, street name..."
                placeholderTextColor={COLORS.muted}
                value={searchText}
                onChangeText={setSearchText}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
              />
              {loadingSearch && (
                <ActivityIndicator
                  style={styles.searchLoader}
                  size="small"
                  color={COLORS.primary}
                />
              )}
            </View>
            {/* Location Not Enabled Notice */}
            {!hasLocationPermission && (
              <View style={styles.locationNoticeContainer}>
                <View style={styles.locationNotice}>
                  <Text style={styles.locationIcon}>📍</Text>
                  <View style={styles.locationNoticeTextContainer}>
                    <Text style={styles.locationNoticeTitle}>
                      Device location not enabled
                    </Text>
                    <Text style={styles.locationNoticeSubtitle}>
                      Tap here to enable your device location for a better
                      experience
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.enableButton}
                    onPress={handleTurnOnLocation}>
                    <Text style={styles.enableButtonText}>Enable</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            {/* Search Results */}
            {showResults && predictions.length > 0 && (
              <FlatList
                data={predictions}
                keyExtractor={item => item.place_id}
                renderItem={renderPrediction}
                style={styles.resultsList}
                keyboardShouldPersistTaps="handled"
              />
            )}
            {/* No Results */}
            {showResults && predictions.length === 0 && !loadingSearch && (
              <View style={styles.noResults}>
                <Text style={styles.noResultsText}>No locations found</Text>
              </View>
            )}
            {/* Ola Attribution */}
            <View style={styles.olaAttribution}>
              <Text style={styles.poweredByText}>powered by </Text>
              <Text style={styles.olaText}>Ola Maps</Text>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
      {(loadingLocation || addressLoading) && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingBox}>
            <Loader visible={loadingLocation || addressLoading} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  header: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    marginRight: 16,
  },
  backArrow: {
    fontSize: 24,
    color: COLORS.textPrimary,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
  },
  searchIcon: {
    marginRight: 12,
    fontSize: 16,
  },
  searchPlaceholder: {
    color: COLORS.muted,
    fontSize: 16,
  },
  map: {
    flex: 1,
  },
  markerFixed: {
    position: 'absolute',
    left: width / 2 - 20,
  },
  currentLocationContainer: {
    position: 'absolute',
    bottom: 200,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  currentLocationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  currentLocationButtonDisabled: {
    opacity: 0.6,
  },
  locationIcon: {
    marginRight: 8,
  },
  currentLocationText: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  deliveryInfo: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    height: 100,
  },
  deliveryLabel: {
    fontSize: 12,
    color: COLORS.accent,
    fontWeight: '600',
    marginBottom: 12,
  },
  addressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  locationPin: {
    fontSize: 16,
    marginRight: 12,
  },
  addressTextContainer: {
    flex: 1,
    marginRight: 8,
  },
  addressTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  addressSubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  changeText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  addDetailsButton: {
    backgroundColor: COLORS.primary,
    marginHorizontal: 16,
    marginVertical: 16,
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  addDetailsText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalBackground: {
    flex: 1,
  },
  bottomSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: height * 0.9,
    paddingTop: 16,
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 1,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    color: COLORS.muted,
  },
  bottomSheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  bottomSheetTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: 24,
    marginTop: 8,
  },
  receiverSection: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 12,
  },
  currentAddressSection: {
    marginBottom: 24,
  },
  currentAddressContainer: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    padding: 16,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  currentAddress: {
    fontSize: 15,
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: 10,
    lineHeight: 20,
  },
  changeButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  changeButtonText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  mapPinNote: {
    fontSize: 12,
    color: COLORS.muted,
  },
  formSection: {
    marginBottom: 32,
  },
  textInput: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 16,
    minHeight: 50,
    color: COLORS.textPrimary,
  },
  pickerButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickerButtonText: {
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  pickerDisabled: {
    backgroundColor: '#f5f5f5',
    borderColor: '#e0e0e0',
  },
  pickerArrow: {
    fontSize: 12,
    color: COLORS.muted,
  },
  selectedPickerItem: {
    backgroundColor: 'rgba(50, 16, 94, 0.08)',
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  confirmButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 32,
  },
  confirmButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  confirmButtonSubmitting: {
    backgroundColor: 'rgba(50, 16, 94, 0.6)',
    paddingVertical: 16,
  },
  confirmButtonDisabled: {
    backgroundColor: '#E0E0E0',
  },
  confirmButtonTextDisabled: {
    color: COLORS.muted,
  },
  confirmButtonTextSubmitting: {
    opacity: 0.8,
  },

  // Search Modal Styles
  searchModalOverlay: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  searchModalContainer: {
    flex: 1,
  },
  searchModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    backgroundColor: COLORS.white,
  },
  searchModalBackButton: {
    marginRight: 16,
  },
  searchModalTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  searchModalInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  searchModalInput: {
    flex: 1,
    fontSize: 16,
    color: COLORS.textPrimary,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 8,
    marginLeft: 8,
  },
  searchLoader: {
    marginLeft: 10,
  },
  locationNoticeContainer: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: COLORS.white,
  },
  locationNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.highlight,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  locationNoticeTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
  locationNoticeTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 4,
  },
  locationNoticeSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  enableButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  enableButtonText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  searchModalContent: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  resultsList: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  predictionItem: {
    padding: 15,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  mainText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  secondaryText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  noResults: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  noResultsText: {
    fontSize: 16,
    color: COLORS.muted,
  },
  olaAttribution: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: COLORS.white,
  },
  poweredByText: {
    fontSize: 12,
    color: COLORS.muted,
  },
  olaText: {
    fontSize: 12,
    color: '#00A870',
    fontWeight: '500',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  loadingBox: {
    paddingVertical: 20,
    paddingHorizontal: 30,
  },
  loadingText: {
    fontSize: 16,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },

  // VIDEO GUIDE STYLES
  videoSectionWrapper: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: COLORS.white,
  },
  videoHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    marginBottom: 4,
  },
  videoHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  videoHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8719C6',
  },
  videoDurationPill: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  videoDurationPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#8719C6',
  },
  videoToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  videoToggleBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8719C6',
  },
  videoCard: {
    width: '100%',
    height: 185,
    backgroundColor: '#261D44',
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#8719C6',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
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
    width: 44,
    height: 44,
    borderRadius: 22,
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
    height: 32,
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

export default AddAddress;

const initialRegion: Region = {
  latitude: 23.374006327619544,
  longitude: 85.28834426881085,
  latitudeDelta: 0.0001,
  longitudeDelta: 0.0020,
};
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GoogleMap, useJsApiLoader, Marker } from '@react-google-maps/api';

const containerStyle = {
  width: '100%',
  height: '300px',
  borderRadius: '8px',
  border: '1px solid #ddd'
};

const defaultCenter = {
  lat: -19.03332, // Default to Sucre, Bolivia if no coords provided
  lng: -65.26274
};

const classicStyle = [
  { featureType: "water", stylers: [{ color: "#aadaff" }] },
  { featureType: "landscape.natural", stylers: [{ color: "#ebebdf" }] },
  { featureType: "landscape.man_made", stylers: [{ color: "#f5f5f5" }] },
  { featureType: "poi.park", stylers: [{ color: "#c8df9f" }] },
  { featureType: "road.highway", stylers: [{ color: "#f8c967" }] },
  { featureType: "road.arterial", stylers: [{ color: "#ffffff" }] },
  { featureType: "road.local", stylers: [{ color: "#ffffff" }] }
];

const LocationPicker = ({ lat, lng, onChange }) => {
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: process.env.REACT_APP_GOOGLE_MAPS_API_KEY
  });

  const [map, setMap] = useState(null);
  const [center, setCenter] = useState(defaultCenter);
  const [markerPos, setMarkerPos] = useState(defaultCenter);
  const geocoderRef = useRef(null);

  useEffect(() => {
    if (lat && lng) {
      const pos = { lat: parseFloat(lat), lng: parseFloat(lng) };
      setCenter(pos);
      setMarkerPos(pos);
    }
  }, [lat, lng]);

  const onLoad = useCallback(function callback(mapInstance) {
    setMap(mapInstance);
    if (window.google) {
      geocoderRef.current = new window.google.maps.Geocoder();
    }
  }, []);

  const onUnmount = useCallback(function callback(mapInstance) {
    setMap(null);
  }, []);

  const reverseGeocode = (position) => {
    if (!geocoderRef.current) return;
    
    geocoderRef.current.geocode({ location: position }, (results, status) => {
      if (status === 'OK' && results[0]) {
        let city = '';
        let address = results[0].formatted_address;
        
        // Find city from address components
        for (let i = 0; i < results[0].address_components.length; i++) {
          const types = results[0].address_components[i].types;
          if (types.includes('locality') || types.includes('administrative_area_level_2')) {
            city = results[0].address_components[i].long_name;
            break;
          }
        }

        onChange({
          lat: position.lat(),
          lng: position.lng(),
          direccion: address,
          ciudad: city
        });
      } else {
        // Fallback if geocoding fails
        onChange({
          lat: position.lat(),
          lng: position.lng()
        });
      }
    });
  };

  const handleMarkerDragEnd = (e) => {
    const newPos = e.latLng;
    setMarkerPos({ lat: newPos.lat(), lng: newPos.lng() });
    reverseGeocode(newPos);
  };

  const handleMapClick = (e) => {
    const newPos = e.latLng;
    setMarkerPos({ lat: newPos.lat(), lng: newPos.lng() });
    reverseGeocode(newPos);
  };

  return isLoaded ? (
    <div style={{ marginBottom: '1rem' }}>
      <GoogleMap
        mapContainerStyle={containerStyle}
        center={center}
        zoom={13}
        options={{ styles: classicStyle }}
        onLoad={onLoad}
        onUnmount={onUnmount}
        onClick={handleMapClick}
      >
        <Marker
          position={markerPos}
          draggable={true}
          onDragEnd={handleMarkerDragEnd}
        />
      </GoogleMap>
      <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
        Haz clic en el mapa o arrastra el marcador para seleccionar tu ubicación.
      </div>
    </div>
  ) : (
    <div style={{ height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f5f5', borderRadius: '8px' }}>
      Cargando mapa...
    </div>
  );
};

export default React.memo(LocationPicker);

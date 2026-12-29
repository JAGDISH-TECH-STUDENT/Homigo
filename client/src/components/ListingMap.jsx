import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

const DefaultIcon = L.divIcon({
  className: 'custom-map-marker',
  html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.3));">
    <svg width="32" height="36" viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 0C5.37 0 0 5.37 0 12C0 20.5 12 28 12 28C12 28 24 20.5 24 12C24 5.37 18.63 0 12 0Z" fill="#0066ff"/>
      <circle cx="12" cy="11.5" r="4.5" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
  popupAnchor: [0, -34],
});

L.Marker.prototype.options.icon = DefaultIcon;

const THUNDERFOREST_API_KEY = import.meta.env.VITE_THUNDERFOREST_API_KEY;
const tileUrl = THUNDERFOREST_API_KEY
  ? `https://tile.thunderforest.com/neighbourhood/{z}/{x}/{y}.png?apikey=${THUNDERFOREST_API_KEY}`
  : null;

export default function ListingMap({ lat, lng, title, zoom = 13 }) {
  if (!lat || !lng) {
    return (
      <div style={{ height: 300, background: '#f0f0f0', borderRadius: 'var(--radius)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="text-light">Location not available</p>
      </div>
    );
  }

  if (!tileUrl) {
    return (
      <div style={{ height: 300, background: '#f0f0f0', borderRadius: 'var(--radius)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="text-light">Map is not configured. Set VITE_THUNDERFOREST_API_KEY.</p>
      </div>
    );
  }

  return (
    <MapContainer center={[lat, lng]} zoom={zoom} style={{ height: 300, borderRadius: 'var(--radius)', zIndex: 1 }}>
      <TileLayer
        url={tileUrl}
        attribution='&copy; <a href="https://www.thunderforest.com/">Thunderforest</a> | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        eventListeners={{
          tileerror: (e) => {
            console.error('Tile failed to load:', e.tile?.src || e);
          }
        }}
      />
      <Marker position={[lat, lng]}>
        <Popup>{title}</Popup>
      </Marker>
    </MapContainer>
  );
}
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const icon = (text, kind) => L.divIcon({ className: '', html: `<span class="pin ${kind || ''}">${text}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });

export default function MapView({ markers = [], line, streets = true, onPick, center }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: !!pick.current }).setView(center || [-34.6, -58.45], center ? 14 : 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    m.attributionControl.setPrefix(false);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', (e) => pick.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    const watch = new ResizeObserver(() => m.invalidateSize());
    watch.observe(box.current);
    return () => { watch.disconnect(); m.remove(); };
  }, []);
  const signature = JSON.stringify([markers, line?.length, line?.[0], line?.at(-1), streets]);
  useEffect(() => {
    layer.current.clearLayers();
    if (line?.length > 1) L.polyline(line, { color: '#10484a', weight: 5, opacity: 0.8, dashArray: streets ? null : '6 9' }).addTo(layer.current);
    markers.forEach((k) => L.marker([k.lat, k.lng], { icon: icon(k.text, k.kind), title: k.title, keyboard: false, zIndexOffset: k.kind === 'next' ? 500 : 0 }).addTo(layer.current));
    const all = [...markers.map((k) => [k.lat, k.lng]), ...(line || [])];
    if (all.length > 1) map.current.fitBounds(all, { paddingTopLeft: [56, 28], paddingBottomRight: [28, 36] });
    else if (all.length) map.current.setView(all[0], 16);
  }, [signature]);
  return <div className="map" ref={box} role="region" aria-label="Mapa" />;
}

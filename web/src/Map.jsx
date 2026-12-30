import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const icon = (text, kind) => L.divIcon({ className: '', html: `<span class="pin ${kind || ''}">${text}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });

// `focus` centra un punto; al cambiar `fit` se vuelve a encuadrar todo.
export default function MapView({ markers = [], line, streets = true, onPick, onSelect, center, me, focus, fit = 0 }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), dot = useRef(null), on = useRef({});
  on.current = { onPick, onSelect };
  const points = [...markers.map((k) => [k.lat, k.lng]), ...(line || [])];
  useEffect(() => {
    const m = L.map(box.current, { scrollWheelZoom: !!onPick, zoomControl: false, zoomAnimation: !onPick }).setView(center || [-34.6, -58.45], center ? 14 : 5);
    L.control.zoom({ position: 'topleft', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    m.attributionControl.setPrefix(false).setPosition('topright');
    layer.current = L.layerGroup().addTo(m);
    m.on('click', (e) => on.current.onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    const watch = new ResizeObserver(() => m.invalidateSize());
    watch.observe(box.current);
    return () => { watch.disconnect(); m.stop(); m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    layer.current.clearLayers();
    if (line?.length > 1) {
      L.polyline(line, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(layer.current);
      L.polyline(line, { color: '#10484a', weight: 5, opacity: 0.9, dashArray: streets ? null : '6 9', interactive: false }).addTo(layer.current);
    }
    for (const k of markers) {
      const pin = L.marker([k.lat, k.lng], { icon: icon(k.text, k.kind), title: k.title, alt: k.title, keyboard: false, interactive: !!k.id, zIndexOffset: /on/.test(k.kind || '') ? 900 : k.id ? 400 : 0 }).addTo(layer.current);
      if (k.id) pin.on('click', () => on.current.onSelect?.(k.id));
    }
  }, [JSON.stringify([markers, line?.length, line?.[1], line?.at(-2), streets])]);
  // Se encuadra solo cuando cambian los lugares, no al elegir una parada.
  useEffect(() => {
    const pad = onSelect ? { paddingTopLeft: [50, 34], paddingBottomRight: [34, 34] } : { padding: [28, 28] };
    if (points.length > 1) map.current.fitBounds(points, pad); else if (points.length) map.current.setView(points[0], 16);
  }, [JSON.stringify([markers.map((k) => [k.lat, k.lng]).sort(), line?.length]), fit]);
  useEffect(() => { if (focus) map.current.setView([focus.lat, focus.lng], Math.max(15, map.current.getZoom()), { animate: !matchMedia('(prefers-reduced-motion: reduce)').matches }); }, [focus]);
  useEffect(() => {
    dot.current?.remove(); dot.current = null;
    if (me) dot.current = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: '<span class="me-dot"></span>', iconSize: [20, 20], iconAnchor: [10, 10] }), interactive: false, zIndexOffset: 1000 }).addTo(map.current);
  }, [me?.lat, me?.lng]);
  return <div className="map" ref={box} role="region" aria-label="Mapa" />;
}

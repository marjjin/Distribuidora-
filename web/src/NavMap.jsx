import { useEffect, useRef } from 'react';
import { LngLatBounds, Map as GLMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';

setWorkerUrl(workerUrl);
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
// Si el mapa vectorial no responde, se usan las imágenes de OpenStreetMap.
const RASTER = { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: `&copy; ${OSM}` } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const feature = (coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordinates.length > 1 ? coordinates : [] } });
const element = (html, className) => { const e = document.createElement('div'); e.className = className || ''; e.innerHTML = html; return e; };

export default function NavMap({ me, active, later, markers, follow, overview, onMove, onFail }) {
  const box = useRef(null), map = useRef(null), ready = useRef(false), pins = useRef([]), arrow = useRef(null), shown = useRef(null), latest = useRef({});
  latest.current = { active, later, onMove };
  const paint = () => {
    if (!ready.current) return;
    map.current.getSource('later').setData(feature(latest.current.later));
    map.current.getSource('active').setData(feature(latest.current.active));
  };
  useEffect(() => {
    let alive = true, frame;
    (async () => {
      let style = RASTER;
      try { const r = await fetch(STYLE, { signal: AbortSignal.timeout(6000) }); if (r.ok) style = await r.json(); } catch { /* queda el alternativo */ }
      if (!alive) return;
      let m;
      try { m = new GLMap({ container: box.current, style, center: [me.lng, me.lat], zoom: 15.5, pitch: 50, bearing: me.heading || 0, attributionControl: { compact: true }, maxPitch: 60 }); }
      catch { onFail(); return; }
      map.current = m;
      m.on('load', () => {
        if (!alive) return;
        const round = { 'line-cap': 'round', 'line-join': 'round' };
        for (const id of ['later', 'active']) m.addSource(id, { type: 'geojson', data: feature([]) });
        m.addLayer({ id: 'later', type: 'line', source: 'later', layout: round, paint: { 'line-color': '#7fa3a3', 'line-width': 6 } });
        m.addLayer({ id: 'casing', type: 'line', source: 'active', layout: round, paint: { 'line-color': '#ffffff', 'line-width': 14 } });
        m.addLayer({ id: 'active', type: 'line', source: 'active', layout: round, paint: { 'line-color': '#1f6feb', 'line-width': 9 } });
        ready.current = true; paint();
        box.current?.setAttribute('data-ready', '');
      });
      for (const e of ['dragstart', 'wheel', 'touchstart']) m.on(e, (ev) => { if (e !== 'touchstart' || ev.points?.length > 1) latest.current.onMove(); });
    })();
    return () => { alive = false; cancelAnimationFrame(frame); ready.current = false; map.current?.remove(); map.current = null; };
  }, []);
  useEffect(paint, [active, later]);

  // El vehículo se desliza de una posición a la otra; la cámara lo acompaña.
  useEffect(() => {
    let frame, tries;
    const draw = () => {
      const m = map.current;
      if (!m) { tries = setTimeout(draw, 200); return; }
      if (!arrow.current || arrow.current.owner !== m) {
        const marker = new Marker({ element: element('<svg viewBox="0 0 48 48" width="56" height="56"><circle cx="24" cy="24" r="21" fill="#fff"/><path d="M24 9l11 27-11-6-11 6z" fill="#1f6feb"/></svg>', 'nav-arrow'), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([me.lng, me.lat]).addTo(m);
        arrow.current = { owner: m, marker }; shown.current = me;
      }
      const from = shown.current, turn = ((me.heading - from.heading + 540) % 360) - 180, began = performance.now(), ms = calm ? 0 : me.ms || 900;
      const step = (now) => {
        const k = ms ? Math.min(1, (now - began) / ms) : 1;
        const at = { lat: from.lat + (me.lat - from.lat) * k, lng: from.lng + (me.lng - from.lng) * k, heading: from.heading + turn * k };
        shown.current = at; arrow.current?.marker.setLngLat([at.lng, at.lat]).setRotation(at.heading);
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      if (follow) m.easeTo({ center: [me.lng, me.lat], bearing: me.heading, pitch: 50, zoom: me.speed > 14 ? 15.6 : 16.8, padding: { top: Math.round(box.current.clientHeight * 0.38), bottom: 0, left: 0, right: 0 }, duration: ms, easing: (x) => x });
    };
    draw();
    return () => { cancelAnimationFrame(frame); clearTimeout(tries); };
  }, [me, follow]);

  const signature = JSON.stringify(markers);
  useEffect(() => {
    let wait;
    const place = () => {
      if (!map.current) { wait = setTimeout(place, 200); return; }
      pins.current.forEach((p) => p.remove());
      pins.current = markers.map((k) => new Marker({ element: element(`<span class="pin ${k.kind || ''}">${k.text}</span>`), anchor: 'center' }).setLngLat([k.lng, k.lat]).addTo(map.current));
    };
    place();
    return () => clearTimeout(wait);
  }, [signature]);
  useEffect(() => {
    if (!overview || !map.current) return;
    const b = new LngLatBounds();
    [...active, ...later, ...markers.map((k) => [k.lng, k.lat]), [me.lng, me.lat]].forEach((p) => b.extend(p));
    map.current.fitBounds(b, { padding: { top: 130, bottom: 40, left: 50, right: 70 }, pitch: 0, bearing: 0, duration: calm ? 0 : 700 });
  }, [overview]);
  return <div className="nav-map" ref={box} role="region" aria-label="Mapa de navegación" />;
}

import React, { useEffect, useRef } from 'react';
import vietmapgl from '@vietmap/vietmap-gl-js/dist/vietmap-gl.js';
import '@vietmap/vietmap-gl-js/dist/vietmap-gl.css';

const TILE_KEY = (import.meta as any).env?.VITE_VIETMAP_TILE_KEY || '';
// Khung mặc định khi chưa có tuyến: khu vực TP.HCM và lân cận
const DEFAULT_CENTER: [number, number] = [106.7, 10.8];
const DRAW_MS = 700;

interface RouteMapProps {
  // Đường đi [lng, lat] từ /api/maps?type=route; chưa có thì bản đồ hiện sẵn khung mặc định
  line?: [number, number][];
  bbox?: [number, number, number, number];
}

const lineData = (coords: [number, number][]) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates: coords },
});

// Bản đồ nhỏ vẽ đường đi A → B. Tạo bản đồ một lần (tải sẵn nền), có tuyến thì vẽ đường chạy dần.
// Tách chunk riêng để trang khách không phải tải thư viện bản đồ ngay lúc mở trang.
const RouteMap: React.FC<RouteMapProps> = ({ line, bbox }) => {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const readyRef = useRef(false);
  const markersRef = useRef<any[]>([]);
  const drawRef = useRef<() => void>(() => {});

  // Tạo bản đồ một lần
  useEffect(() => {
    if (!el.current || !TILE_KEY) return;
    const map = new vietmapgl.Map({
      container: el.current,
      style: `https://maps.vietmap.vn/maps/styles/tm/style.json?apikey=${TILE_KEY}`,
      center: DEFAULT_CENTER,
      zoom: 8,
      attributionControl: false,
    });
    map.addControl(new vietmapgl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => {
      map.addSource('route', { type: 'geojson', data: lineData([]) });
      map.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#2563eb', 'line-width': 4 },
      });
      readyRef.current = true;
      drawRef.current();
    });
    mapRef.current = map;
    return () => {
      readyRef.current = false;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Có tuyến mới: trượt khung bản đồ tới tuyến và vẽ đường chạy dần từ điểm đi tới điểm đến
  useEffect(() => {
    let raf = 0;
    drawRef.current = () => {
      const map = mapRef.current;
      if (!map || !readyRef.current) return;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      const src = map.getSource('route');
      if (!line || line.length < 2) {
        src?.setData(lineData([]));
        return;
      }
      if (bbox) map.fitBounds(bbox, { padding: 30, duration: DRAW_MS });
      markersRef.current.push(new vietmapgl.Marker({ color: '#16a34a' }).setLngLat(line[0]).addTo(map));
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DRAW_MS);
        src?.setData(lineData(line.slice(0, Math.max(2, Math.ceil(line.length * t)))));
        if (t < 1) raf = requestAnimationFrame(step);
        else markersRef.current.push(new vietmapgl.Marker({ color: '#dc2626' }).setLngLat(line[line.length - 1]).addTo(map));
      };
      raf = requestAnimationFrame(step);
    };
    drawRef.current();
    return () => cancelAnimationFrame(raf);
  }, [line, bbox]);

  if (!TILE_KEY) return null;
  return <div ref={el} className="h-52 w-full rounded-xl overflow-hidden border border-slate-200" />;
};

export default RouteMap;

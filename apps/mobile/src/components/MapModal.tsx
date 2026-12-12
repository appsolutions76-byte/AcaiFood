"use client";

import React, { useEffect, useRef, useState } from "react";
import { haversineKm, useAppStore } from "@/store/useAppStore";
import { supabase } from "@/lib/supabase";
import { buildGoogleMapsUrl, isDefaultFallbackCoord, isValidCoord, joinAddress, shouldUseCoordOverAddress } from "@/lib/mapNavigation";

export interface MapPoint {
  lat: number;
  lng: number;
  name: string;
  veiculo?: string;
  address?: string;
  bairro?: string;
  cidade?: string;
  isApprox?: boolean;
}

interface MapModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId?: string | null;
  origem: MapPoint | null;
  destino: MapPoint | null;
  motorista?: MapPoint | null;
  origemUserId?: string | null;
  destinoUserId?: string | null;
  motoristaUserId?: string | null;
  orderDistanceKm?: number;
  isRadarPreview?: boolean;
}

const escapeHtml = (s: string) =>
  String(s || "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string)
  );

export function MapModal({
  isOpen,
  onClose,
  orderId,
  origem,
  destino,
  motorista,
  origemUserId,
  destinoUserId,
  motoristaUserId,
  orderDistanceKm,
  isRadarPreview,
}: MapModalProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const [realDistLojaCliente, setRealDistLojaCliente] = useState<number | null>(null);
  const [realDistMotoLoja, setRealDistMotoLoja] = useState<number | null>(null);

  // R76: espelhamento ao vivo das coordenadas mais recentes no banco (loja, cliente e motorista)
  // enquanto o mapa estiver aberto, mantendo Leaflet e Google Maps 100% sincronizados.
  const [livePoints, setLivePoints] = useState<{
    origem?: MapPoint | null;
    destino?: MapPoint | null;
    motorista?: MapPoint | null;
  }>({});

  useEffect(() => {
    if (!isOpen) {
      setLivePoints({});
      return;
    }
    const ids = Array.from(
      new Set([origemUserId, !orderId ? destinoUserId : null, motoristaUserId].filter((id): id is string => Boolean(id && id.length > 8)))
    );
    const hasOrderSync = Boolean(orderId && !isRadarPreview);
    if (ids.length === 0 && !hasOrderSync) return;

    let cancelled = false;
    const syncFreshCoords = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const [usersRes, orderRes] = await Promise.all([
          ids.length > 0
            ? supabase
                .from("users")
                .select("id, latitude, longitude, endereco, address, bairro, cidade")
                .in("id", ids)
            : Promise.resolve({ data: [] as any[] }),
          hasOrderSync && orderId
            ? supabase
                .from("orders")
                .select("delivery_lat, delivery_lng, delivery_address")
                .eq("id", orderId)
                .maybeSingle()
            : Promise.resolve({ data: null as any }),
        ]);
        if (cancelled) return;

        const data = Array.isArray(usersRes?.data) ? usersRes.data : [];
        const byId = new Map<string, any>();
        data.forEach((u: any) => byId.set(String(u.id), u));
        const storeApi = useAppStore.getState();

        const nextLive: { origem?: MapPoint | null; destino?: MapPoint | null; motorista?: MapPoint | null } = {};

        if (origemUserId && byId.has(origemUserId) && origem) {
          const u = byId.get(origemUserId);
          const lat = Number(u.latitude || 0);
          const lng = Number(u.longitude || 0);
          const bairro = u.bairro || origem.bairro;
          const cidade = u.cidade || origem.cidade;
          const addr = joinAddress(u.endereco || u.address || origem.address, bairro, cidade) || origem.address;
          if (shouldUseCoordOverAddress(lat, lng, addr, bairro, cidade)) {
            storeApi.setLocalUserLocation(origemUserId, lat, lng);
            nextLive.origem = { ...origem, lat, lng, address: addr, bairro, cidade };
          } else {
            nextLive.origem = { ...origem, address: addr, bairro, cidade };
          }
        }

        // R78 (CR-06): para pedidos (orderId presente), o destino espelha EXCLUSIVAMENTE orders.delivery_lat/lng,
        // nunca sobrescrevendo o ponto do pedido ("Onde Estou Agora" / "Atualizar meu ponto") pelo GPS residencial de users.
        if (hasOrderSync && orderRes?.data && destino) {
          const oLat = Number(orderRes.data.delivery_lat || 0);
          const oLng = Number(orderRes.data.delivery_lng || 0);
          const oAddr = orderRes.data.delivery_address || destino.address;
          if (shouldUseCoordOverAddress(oLat, oLng, oAddr, destino.bairro, destino.cidade)) {
            nextLive.destino = { ...destino, lat: oLat, lng: oLng, address: oAddr };
          }
        } else if (!orderId && destinoUserId && !isRadarPreview && byId.has(destinoUserId) && destino) {
          const u = byId.get(destinoUserId);
          const lat = Number(u.latitude || 0);
          const lng = Number(u.longitude || 0);
          const bairro = destino.bairro || u.bairro;
          const cidade = destino.cidade || u.cidade;
          const hadDestCoord = isValidCoord(destino.lat, destino.lng);
          if (hadDestCoord && shouldUseCoordOverAddress(lat, lng, destino.address, bairro, cidade)) {
            storeApi.setLocalUserLocation(destinoUserId, lat, lng);
            nextLive.destino = { ...destino, lat, lng, bairro, cidade };
          }
        }

        if (motoristaUserId && byId.has(motoristaUserId)) {
          const u = byId.get(motoristaUserId);
          const lat = Number(u.latitude || 0);
          const lng = Number(u.longitude || 0);
          if (isValidCoord(lat, lng) && !isDefaultFallbackCoord(lat, lng)) {
            storeApi.setLocalUserLocation(motoristaUserId, lat, lng);
            nextLive.motorista = {
              ...(motorista || { name: "Entregador", lat, lng }),
              lat,
              lng,
            };
          }
        }

        if (!cancelled) setLivePoints(nextLive);
      } catch (_e) {}
    };

    syncFreshCoords();
    const timer = setInterval(syncFreshCoords, 12000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isOpen, orderId, origemUserId, destinoUserId, motoristaUserId, isRadarPreview, origem, destino, motorista]);

  // Referências persistentes para evitar oscilação do Leaflet
  const markerOrigemRef = useRef<any>(null);
  const markerDestinoRef = useRef<any>(null);
  const markerMotoristaRef = useRef<any>(null);
  const polylineEntregaRef = useRef<any>(null);
  const polylineRetiradaRef = useRef<any>(null);
  const lastBoundsKeyRef = useRef<string>("");

  const p1 = livePoints.origem ?? origem;
  const p2 = livePoints.destino ?? destino;
  const pm = livePoints.motorista ?? motorista;

  const hasP1Coords = isValidCoord(p1?.lat, p1?.lng);
  const hasP2Coords = isValidCoord(p2?.lat, p2?.lng);
  const hasPmCoords = isValidCoord(pm?.lat, pm?.lng);
  const hasAnyCoords = hasP1Coords || hasP2Coords || hasPmCoords;

  const p1Lat = hasP1Coords ? Number(p1!.lat) : 0;
  const p1Lng = hasP1Coords ? Number(p1!.lng) : 0;
  const p1Name = p1?.name || "Retirada";

  const p2Lat = hasP2Coords ? Number(p2!.lat) : 0;
  const p2Lng = hasP2Coords ? Number(p2!.lng) : 0;
  const p2Name = p2?.name || "Entrega";

  const pmLat = hasPmCoords ? Number(pm!.lat) : 0;
  const pmLng = hasPmCoords ? Number(pm!.lng) : 0;
  const pmName = pm?.name || "Entregador";
  const pmVeiculo = pm?.veiculo || "";

  // 1. Injetar assets do Leaflet dinamicamente se ainda não presentes
  useEffect(() => {
    if (!isOpen) return;

    const L = (window as any).L;
    if (L) {
      setLeafletLoaded(true);
      return;
    }

    const cssId = "leaflet-cdn-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    const jsId = "leaflet-cdn-js";
    let checkInterval: ReturnType<typeof setInterval> | null = null;
    if (!document.getElementById(jsId)) {
      const script = document.createElement("script");
      script.id = jsId;
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.async = true;
      script.onload = () => {
        setLeafletLoaded(true);
      };
      document.body.appendChild(script);
    } else {
      let attempts = 0;
      checkInterval = setInterval(() => {
        attempts += 1;
        if ((window as any).L) {
          setLeafletLoaded(true);
          if (checkInterval) clearInterval(checkInterval);
          checkInterval = null;
        } else if (attempts >= 100) {
          if (checkInterval) clearInterval(checkInterval);
          checkInterval = null;
        }
      }, 100);
    }
    return () => {
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [isOpen]);

  // 2. Destruir mapa e limpar referências/distâncias quando o modal fechar
  useEffect(() => {
    if (!isOpen) {
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (_e) {}
        mapInstanceRef.current = null;
      }
      markerOrigemRef.current = null;
      markerDestinoRef.current = null;
      markerMotoristaRef.current = null;
      polylineEntregaRef.current = null;
      polylineRetiradaRef.current = null;
      lastBoundsKeyRef.current = "";
      setRealDistLojaCliente(null);
      setRealDistMotoLoja(null);
    }
  }, [isOpen]);

  // 3. Montar e atualizar dinamicamente o mapa Leaflet
  useEffect(() => {
    if (!isOpen || !leafletLoaded || !hasAnyCoords) return;

    const L = (window as any).L;
    if (!L || !mapContainerRef.current) return;

    let cancelled = false;
    setRealDistLojaCliente(null);
    setRealDistMotoLoja(null);

    const initialCenter: [number, number] = hasP1Coords
      ? [p1Lat, p1Lng]
      : hasP2Coords
        ? [p2Lat, p2Lng]
        : [pmLat, pmLng];

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        scrollWheelZoom: true,
        doubleClickZoom: true,
        touchZoom: true,
      }).setView(initialCenter, 14);

      mapInstanceRef.current = map;

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        subdomains: ["a", "b", "c"],
        maxZoom: 19,
      }).addTo(map);
    }

    const map = mapInstanceRef.current;

    const createEmojiIcon = (emoji: string, label: string) => {
      const safeLabel = escapeHtml(label);
      return L.divIcon({
        html: `<div style="display: flex; flex-direction: column; align-items: center; justify-content: center; position: relative; width: 30px; height: 30px;">
                 <span style="font-size: 28px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.35));">${emoji}</span>
                 <div style="position: absolute; top: -20px; background: white; color: #1f2937; font-weight: bold; font-size: 10px; padding: 2px 6px; border-radius: 4px; border: 1px solid #d1d5db; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.15); pointer-events: none;">${safeLabel}</div>
               </div>`,
        className: "custom-leaflet-emoji-icon",
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
    };

    const boundsPoints: Array<[number, number]> = [];

    // Marcador de Origem (Loja/Fornecedor)
    if (hasP1Coords) {
      const iconOrigem = createEmojiIcon(pmVeiculo === "Caminhão" ? "🏭" : "🏪", p1Name);
      if (!markerOrigemRef.current) {
        markerOrigemRef.current = L.marker([p1Lat, p1Lng], { icon: iconOrigem }).addTo(map);
      } else {
        markerOrigemRef.current.setLatLng([p1Lat, p1Lng]).setIcon(iconOrigem);
      }
      boundsPoints.push([p1Lat, p1Lng]);
    } else if (markerOrigemRef.current) {
      map.removeLayer(markerOrigemRef.current);
      markerOrigemRef.current = null;
    }

    // Marcador de Destino (Cliente / Ecoponto)
    if (hasP2Coords) {
      const iconDestino = createEmojiIcon("🏁", p2Name);
      if (!markerDestinoRef.current) {
        markerDestinoRef.current = L.marker([p2Lat, p2Lng], { icon: iconDestino }).addTo(map);
      } else {
        markerDestinoRef.current.setLatLng([p2Lat, p2Lng]).setIcon(iconDestino);
      }
      boundsPoints.push([p2Lat, p2Lng]);
    } else if (markerDestinoRef.current) {
      map.removeLayer(markerDestinoRef.current);
      markerDestinoRef.current = null;
    }

    const fetchOSRMRoute = async (latA: number, lngA: number, latB: number, lngB: number) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const url = `https://router.project-osrm.org/route/v1/driving/${lngA},${latA};${lngB},${latB}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        const data = await res.json();
        if (data.routes && data.routes.length > 0 && data.routes[0].geometry) {
          const coords = data.routes[0].geometry.coordinates;
          const distanceKm =
            typeof data.routes[0].distance === "number"
              ? Number((data.routes[0].distance / 1000).toFixed(1))
              : null;
          return {
            points: coords.map((c: [number, number]) => [c[1], c[0]]),
            distanceKm,
          };
        }
      } catch (_e) {}
      return null;
    };

    // Rota Loja -> Cliente (Linha azul via ruas)
    if (hasP1Coords && hasP2Coords) {
      if (!polylineEntregaRef.current) {
        polylineEntregaRef.current = L.polyline(
          [
            [p1Lat, p1Lng],
            [p2Lat, p2Lng],
          ],
          { color: "#2563eb", weight: 5, opacity: 0.85 }
        ).addTo(map);
      } else {
        polylineEntregaRef.current.setLatLngs([
          [p1Lat, p1Lng],
          [p2Lat, p2Lng],
        ]);
      }

      fetchOSRMRoute(p1Lat, p1Lng, p2Lat, p2Lng).then((res) => {
        if (cancelled) return;
        if (res && polylineEntregaRef.current) {
          polylineEntregaRef.current.setLatLngs(res.points);
          if (res.distanceKm !== null) setRealDistLojaCliente(res.distanceKm);
        }
      });
    } else if (polylineEntregaRef.current) {
      map.removeLayer(polylineEntregaRef.current);
      polylineEntregaRef.current = null;
    }

    // Marcador e rota do Motorista (quando houver GPS real)
    if (hasPmCoords) {
      const motIconEmoji =
        pmVeiculo.toLowerCase().includes("moto")
          ? "🛵"
          : pmVeiculo.toLowerCase().includes("caminh")
            ? "🚚"
            : "🚛";
      const iconMotorista = createEmojiIcon(motIconEmoji, pmName);

      if (!markerMotoristaRef.current) {
        markerMotoristaRef.current = L.marker([pmLat, pmLng], { icon: iconMotorista }).addTo(map);
      } else {
        markerMotoristaRef.current.setLatLng([pmLat, pmLng]).setIcon(iconMotorista);
      }
      boundsPoints.push([pmLat, pmLng]);

      if (hasP1Coords) {
        if (!polylineRetiradaRef.current) {
          polylineRetiradaRef.current = L.polyline(
            [
              [pmLat, pmLng],
              [p1Lat, p1Lng],
            ],
            { color: "#f97316", weight: 4, opacity: 0.85, dashArray: "6, 6" }
          ).addTo(map);
        } else {
          polylineRetiradaRef.current.setLatLngs([
            [pmLat, pmLng],
            [p1Lat, p1Lng],
          ]);
        }

        fetchOSRMRoute(pmLat, pmLng, p1Lat, p1Lng).then((res) => {
          if (cancelled) return;
          if (res && polylineRetiradaRef.current) {
            polylineRetiradaRef.current.setLatLngs(res.points);
            if (res.distanceKm !== null) setRealDistMotoLoja(res.distanceKm);
          }
        });
      } else if (polylineRetiradaRef.current) {
        map.removeLayer(polylineRetiradaRef.current);
        polylineRetiradaRef.current = null;
      }
    } else {
      if (markerMotoristaRef.current) {
        map.removeLayer(markerMotoristaRef.current);
        markerMotoristaRef.current = null;
      }
      if (polylineRetiradaRef.current) {
        map.removeLayer(polylineRetiradaRef.current);
        polylineRetiradaRef.current = null;
      }
    }

    // Auto-Ajustar enquadramento quando os pontos mudarem
    const boundsKey = boundsPoints.map(([la, ln]) => `${la.toFixed(4)},${ln.toFixed(4)}`).join("|");
    if (boundsKey && boundsKey !== lastBoundsKeyRef.current) {
      try {
        if (boundsPoints.length >= 2) {
          map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 16 });
        } else if (boundsPoints.length === 1) {
          map.setView(boundsPoints[0], 15);
        }
      } catch (_e) {}
      lastBoundsKeyRef.current = boundsKey;
    }

    const t1 = setTimeout(() => {
      if (mapInstanceRef.current) mapInstanceRef.current.invalidateSize();
    }, 100);
    const t2 = setTimeout(() => {
      if (mapInstanceRef.current) mapInstanceRef.current.invalidateSize();
    }, 300);
    const t3 = setTimeout(() => {
      if (mapInstanceRef.current) mapInstanceRef.current.invalidateSize();
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [
    isOpen,
    leafletLoaded,
    hasAnyCoords,
    hasP1Coords,
    hasP2Coords,
    hasPmCoords,
    p1Lat,
    p1Lng,
    p1Name,
    p2Lat,
    p2Lng,
    p2Name,
    pmLat,
    pmLng,
    pmName,
    pmVeiculo,
  ]);

  if (!isOpen) return null;

  const fallbackStoreClientDist =
    hasP1Coords && hasP2Coords ? haversineKm(p1Lat, p1Lng, p2Lat, p2Lng) : 0;
  const computedStoreClientDist = realDistLojaCliente ?? fallbackStoreClientDist;

  // No preview do Radar, o pino do cliente é arredondado (~1 km por LGPD),
  // então exibimos a distância oficial calculada do pedido quando disponível.
  const hasOfficialDist = typeof orderDistanceKm === "number" && Number.isFinite(orderDistanceKm) && orderDistanceKm > 0;
  const displayDistLojaCliente =
    (isRadarPreview || !hasP1Coords || !hasP2Coords) && hasOfficialDist
      ? orderDistanceKm!
      : computedStoreClientDist > 0
        ? computedStoreClientDist
        : hasOfficialDist
          ? orderDistanceKm!
          : 0;

  const distMotoLoja =
    realDistMotoLoja ?? (hasPmCoords && hasP1Coords ? haversineKm(pmLat, pmLng, p1Lat, p1Lng) : 0);

  const gmapsLojaUrl = buildGoogleMapsUrl(p1?.lat, p1?.lng, p1?.address || p1?.name, p1?.bairro, p1?.cidade);
  const gmapsClienteUrl = buildGoogleMapsUrl(p2?.lat, p2?.lng, p2?.address || p2?.name, p2?.bairro, p2?.cidade);

  const isApproxDest = Boolean(p2?.isApprox || isRadarPreview);

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-[300] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-zinc-950 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col overflow-hidden max-h-[92vh] animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95 border border-zinc-200 dark:border-zinc-800">
        {/* Header com Legenda da Rota */}
        <div className="bg-gradient-to-r from-purple-800 to-indigo-900 text-white p-4 sm:p-5 flex justify-between items-center shrink-0 shadow-sm">
          <div>
            <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
              <span>🗺️</span> Rota & Trajeto da Entrega
            </h3>
            <p className="text-[11px] text-purple-200 mt-0.5 flex items-center gap-2 flex-wrap">
              {hasPmCoords && <span>🛵 Posição Atual ➔</span>}
              <span>🏪 {p1?.name || "Retirada"} ➔</span>
              <span>🏁 {p2?.name || "Entrega"}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold text-lg flex items-center justify-center transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Container do Mapa Leaflet */}
        <div className="relative w-full h-[45vh] sm:h-[420px] bg-zinc-100 dark:bg-zinc-900 shrink-0 overflow-hidden">
          {hasAnyCoords ? (
            <>
              <div id="acaifood-leaflet-map" ref={mapContainerRef} className="w-full h-full z-10" />

              {/* Legenda visual flutuante sobre o mapa */}
              <div className="absolute top-3 right-3 z-20 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xs p-2.5 rounded-xl shadow-md border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold space-y-1">
                {hasPmCoords && hasP1Coords && (
                  <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <span className="w-3 h-0.5 border-b-2 border-dashed border-amber-500"></span>
                    <span>🛵 ➔ 🏪 {distMotoLoja.toFixed(1)} km</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                  <span className="w-3 h-1 bg-blue-600 rounded"></span>
                  <span>🏪 ➔ 🏁 {displayDistLojaCliente.toFixed(1)} km</span>
                </div>
              </div>

              {(!hasP1Coords || !hasP2Coords) && (
                <div className="absolute bottom-3 left-3 right-3 z-20 bg-amber-950/90 text-amber-100 text-[11px] font-medium px-3 py-2 rounded-xl border border-amber-500/40 shadow-md">
                  ⚠️ {!hasP1Coords ? "A loja ainda não tem GPS salvo — use o botão Google Maps (Retirada) abaixo." : "O destino não possui GPS exato — use o botão Google Maps (Destino) abaixo."}
                </div>
              )}

              {!leafletLoaded && (
                <div className="absolute inset-0 bg-zinc-100 dark:bg-zinc-900 flex flex-col items-center justify-center gap-3 z-20">
                  <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Carregando mapa interativo...</p>
                </div>
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-2">
              <span className="text-3xl">📍</span>
              <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                Coordenadas GPS ainda não cadastradas para este trajeto
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm">
                Use os botões do Google Maps abaixo para navegar pelo endereço escrito.
              </p>
            </div>
          )}
        </div>

        {/* Rodapé com Navegação Externa (Google Maps) e Distâncias */}
        <div className="p-4 bg-zinc-50 dark:bg-zinc-900/90 flex flex-col gap-3 border-t border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-col">
              <span className="font-bold text-zinc-700 dark:text-zinc-300">
                Distância total entre pontos:{" "}
                <strong className="text-purple-600 dark:text-purple-400 text-sm">
                  {displayDistLojaCliente.toFixed(1)} km
                </strong>
              </span>
              {isApproxDest && (
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                  No radar o pino do destino é aproximado (LGPD). O endereço exato libera após aceitar.
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-lg font-bold transition text-xs cursor-pointer"
            >
              Fechar
            </button>
          </div>

          {/* Botões de Ação GPS Direta (Google Maps) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {gmapsLojaUrl && (
              <a
                href={gmapsLojaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-sm text-center active:scale-95"
              >
                📍 Google Maps (Retirada)
              </a>
            )}
            {gmapsClienteUrl && (
              <a
                href={gmapsClienteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-sm text-center active:scale-95"
              >
                📍 {isApproxDest ? "Google Maps (Destino aprox.)" : "Google Maps (Destino)"}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

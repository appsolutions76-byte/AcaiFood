"use client";

import React, { useState } from "react";
import { MapPin, CheckCircle2, AlertTriangle, Navigation, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/store/useAppStore";
import { isValidCoord, isDefaultFallbackCoord } from "@/lib/mapNavigation";

interface StoreGpsConfirmCardProps {
  userId: string;
  lat?: number | null;
  lng?: number | null;
  bairro?: string | null;
  cidade?: string | null;
  themeColor?: "purple" | "emerald";
  label?: string;
}

/**
 * R77: Cartão de confirmação de localização FIXA para Lojas/Batedeiras e Fornecedores.
 * - Mostra status explícito (Confirmado vs Pendente/Fallback).
 * - Ao capturar GPS, exibe precisão (±Xm), link para conferir o pino no Google Maps
 *   e só grava no banco após confirmação explícita de que o usuário está fisicamente no local.
 */
export function StoreGpsConfirmCard({
  userId,
  lat,
  lng,
  bairro,
  cidade,
  themeColor = "purple",
  label = "estabelecimento",
}: StoreGpsConfirmCardProps) {
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [pendingCoords, setPendingCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);

  const hasConfirmedCoord = isValidCoord(lat, lng) && !isDefaultFallbackCoord(lat, lng);

  const handleCapture = async () => {
    if (capturing || saving) return;
    if (hasConfirmedCoord && !pendingCoords) {
      const proceed = window.confirm(
        `A localização do seu ${label} já está confirmada.\n\nSó atualize se você estiver FISICAMENTE no ${label} agora ou se mudou de endereço.\n\nDeseja capturar sua posição atual para conferir no mapa?`
      );
      if (!proceed) return;
    }

    if (typeof window === "undefined" || !navigator.geolocation) {
      setErrorMsg("Seu aparelho/navegador não suporta captura de GPS.");
      return;
    }

    setErrorMsg(null);
    setSavedNotice(false);
    setCapturing(true);

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        });
      });

      const cLat = pos.coords.latitude;
      const cLng = pos.coords.longitude;
      const accuracy = Math.round(pos.coords.accuracy || 0);

      if (!isValidCoord(cLat, cLng)) {
        setErrorMsg("Coordenadas inválidas retornadas pelo GPS. Tente novamente perto da entrada.");
        return;
      }

      setPendingCoords({ lat: cLat, lng: cLng, accuracy });
    } catch {
      setErrorMsg("Não foi possível obter o GPS. Ative a localização do celular e permita o acesso ao AçaíFood.");
    } finally {
      setCapturing(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!pendingCoords || saving) return;
    setSaving(true);
    setErrorMsg(null);

    try {
      const sessionRes = await supabase.auth.getSession();
      const token = sessionRes.data?.session?.access_token;
      const res = await fetch("/api/user/location", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          latitude: pendingCoords.lat,
          longitude: pendingCoords.lng,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Falha ao salvar localização");
      }

      const s = useAppStore.getState();
      s.setLocalUserLocation(userId, pendingCoords.lat, pendingCoords.lng);
      s.fetchAllUsers(true);
      setPendingCoords(null);
      setSavedNotice(true);
    } catch (e: any) {
      setErrorMsg(e?.message || "Erro ao salvar localização do estabelecimento.");
    } finally {
      setSaving(false);
    }
  };

  const accentBtn =
    themeColor === "emerald"
      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
      : "bg-purple-600 hover:bg-purple-700 text-white";

  const currentMapsUrl = hasConfirmedCoord
    ? `https://www.google.com/maps/search/?api=1&query=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`
    : null;

  const pendingMapsUrl = pendingCoords
    ? `https://www.google.com/maps/search/?api=1&query=${pendingCoords.lat.toFixed(6)},${pendingCoords.lng.toFixed(6)}`
    : null;

  return (
    <div
      className={`rounded-2xl p-3.5 sm:p-4 border shadow-xs mb-4 ${
        !hasConfirmedCoord
          ? "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/70"
          : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          {hasConfirmedCoord ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="text-xs">
            <p className="font-extrabold text-zinc-900 dark:text-white flex items-center gap-1.5 flex-wrap">
              <span>
                {hasConfirmedCoord
                  ? `Localização fixa do ${label} confirmada`
                  : `Confirme a localização GPS do seu ${label}`}
              </span>
              {hasConfirmedCoord && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  Fixa
                </span>
              )}
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
              {hasConfirmedCoord ? (
                <>
                  Ponto salvo ({Number(lat).toFixed(5)}, {Number(lng).toFixed(5)})
                  {bairro || cidade ? ` • ${[bairro, cidade].filter(Boolean).join(", ")}` : ""}. Só atualize se estiver no local.
                </>
              ) : (
                <>
                  Quando estiver <strong>fisicamente no {label}</strong>, confirme o GPS abaixo para o frete e a rota do Google Maps dos motoboys saírem exatos.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentMapsUrl && !pendingCoords && (
            <a
              href={currentMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold px-2.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition inline-flex items-center gap-1"
            >
              <MapPin className="w-3.5 h-3.5" /> Ver no Maps
            </a>
          )}
          <button
            type="button"
            onClick={handleCapture}
            disabled={capturing || saving}
            className={`text-xs font-bold px-3 py-2 rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              hasConfirmedCoord
                ? "bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700"
                : accentBtn
            }`}
          >
            {capturing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Capturando GPS...
              </>
            ) : (
              <>
                <Navigation className="w-3.5 h-3.5" />
                {hasConfirmedCoord ? "Atualizar GPS" : "Estou no local — Capturar GPS"}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Pré-visualização antes de gravar definitivamente */}
      {pendingCoords && (
        <div className="mt-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-purple-200 dark:border-purple-800/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-extrabold text-zinc-900 dark:text-white">
                📍 Posição capturada: {pendingCoords.lat.toFixed(6)}, {pendingCoords.lng.toFixed(6)}
              </p>
              <p
                className={`text-[11px] font-semibold mt-0.5 ${
                  pendingCoords.accuracy > 80
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {pendingCoords.accuracy > 80
                  ? `⚠️ Sinal GPS fraco (±${pendingCoords.accuracy} m). Vá próximo à porta/calçada e capture novamente se possível.`
                  : `✅ Boa precisão de GPS (±${pendingCoords.accuracy} m).`}
              </p>
            </div>
            {pendingMapsUrl && (
              <a
                href={pendingMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-1"
              >
                <MapPin className="w-3.5 h-3.5" /> Conferir pino no Google Maps
              </a>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={saving}
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              {saving ? "Salvando..." : `✅ Sim, este pino é meu ${label} — Salvar`}
            </button>
            <button
              type="button"
              onClick={handleCapture}
              disabled={capturing || saving}
              className="text-xs font-bold px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Recapturar
            </button>
            <button
              type="button"
              onClick={() => setPendingCoords(null)}
              disabled={saving}
              className="text-xs font-bold px-3 py-2 rounded-xl text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {savedNotice && (
        <p className="mt-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
          ✅ Localização fixa do {label} atualizada com sucesso! Os motoboys e o Google Maps já verão o novo ponto.
        </p>
      )}
      {errorMsg && (
        <p className="mt-2 text-xs font-bold text-red-600 dark:text-red-400">
          ⚠️ {errorMsg}
        </p>
      )}
    </div>
  );
}

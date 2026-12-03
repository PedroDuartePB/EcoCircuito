import React, { useState } from "react";
import { AlertCircle, CheckCircle2, MapPin, Navigation, X } from "lucide-react";
import { ApiError } from "../../../api/client";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { DEFAULT_REGION } from "../../../shared/config/regionConfig";
import { type PublicSuggestionReceipt } from "../../../shared/types/domain";
import { submitPublicPointSuggestion } from "../services/searchService";

interface PointSuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PointSuggestionModal: React.FC<PointSuggestionModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState<string>(DEFAULT_REGION.city);
  const [stateCode, setStateCode] = useState<string>(DEFAULT_REGION.state);
  const [locationReference, setLocationReference] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [confirmCoords, setConfirmCoords] = useState(false);
  const [notes, setNotes] = useState("");

  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicSuggestionReceipt | null>(null);

  const hasAnyCoordInput = latitude.trim() !== "" || longitude.trim() !== "";

  const resetForm = () => {
    setName("");
    setAddress("");
    setNeighborhood("");
    setCity(DEFAULT_REGION.city);
    setStateCode(DEFAULT_REGION.state);
    setLocationReference("");
    setLatitude("");
    setLongitude("");
    setConfirmCoords(false);
    setNotes("");
    setErrorMsg(null);
    setReceipt(null);
  };

  const handleClose = () => {
    setErrorMsg(null);
    setReceipt(null);
    onClose();
  };

  const handleUseCurrentLocation = () => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg("Geolocalização não é suportada pelo navegador.");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setConfirmCoords(false);
      },
      () => {
        setIsLocating(false);
        setErrorMsg("Não foi possível obter suas coordenadas atuais. Preencha manualmente ou envie sem coordenadas.");
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const hasLat = latitude.trim() !== "";
    const hasLon = longitude.trim() !== "";
    if (hasLat !== hasLon) {
      setErrorMsg("Informe latitude e longitude juntas ou deixe ambas vazias.");
      return;
    }

    const parsedLat = hasLat ? Number(latitude) : null;
    const parsedLon = hasLon ? Number(longitude) : null;
    if (
      (parsedLat !== null && !Number.isFinite(parsedLat)) ||
      (parsedLon !== null && !Number.isFinite(parsedLon))
    ) {
      setErrorMsg("Informe coordenadas geográficas válidas.");
      return;
    }
    if (hasLat && !confirmCoords) {
      setErrorMsg(
        "Confirme explicitamente a posição geográfica antes de enviar com coordenadas."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await submitPublicPointSuggestion({
        name,
        address,
        neighborhood,
        city,
        state: stateCode,
        locationReference,
        latitude: parsedLat,
        longitude: parsedLon,
        notes,
      });
      setReceipt(created);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível enviar a sugestão de ponto no momento."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleModal isOpen={isOpen} onClose={handleClose} titleId="point-suggestion-modal-title">
      <button
        type="button"
        onClick={handleClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar janela de sugestão"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="pr-8 mb-5">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-surface-brandSoft text-ink-accent border border-edge-brand mb-2">
          <MapPin className="w-3.5 h-3.5" />
          <span>Participação Cidadã</span>
        </span>
        <h2
          id="point-suggestion-modal-title"
          className="text-xl sm:text-2xl font-extrabold text-ink-heading"
        >
          Sugerir um ponto de coleta
        </h2>
        <p className="text-xs sm:text-sm text-ink-muted mt-1 leading-relaxed">
          Conhece um local que recebe eletrônicos? Envie a indicação para análise da equipe
          administrativa. Não é necessário informar dados pessoais e o local só aparece no mapa após
          verificação.
        </p>
      </div>

      {errorMsg && (
        <div
          className="mb-4 p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {receipt ? (
        <div
          className="p-5 rounded-2xl bg-status-okBg border border-status-okBorder text-status-okFg space-y-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold">Sugestão recebida com sucesso!</h3>
              <p className="text-xs mt-1 leading-relaxed">{receipt.message}</p>
            </div>
          </div>
          <div className="text-xs bg-surface-card/80 text-ink-base p-3 rounded-xl border border-edge-subtle space-y-1">
            <p>
              <strong>Local sugerido:</strong> {receipt.proposed_name} ({receipt.proposed_city}/
              {receipt.proposed_state})
            </p>
            <p>
              <strong>Status inicial:</strong> {receipt.status} (aguardando moderação)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold"
            >
              Sugerir outro local
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl bg-surface-card border border-edge-strong text-ink-base text-xs font-bold"
            >
              Fechar
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="suggest-name"
                className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Nome do local *
              </label>
              <input
                id="suggest-name"
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Escola Estadual ou Associação do Bairro"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="suggest-address"
                className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Endereço *
              </label>
              <input
                id="suggest-address"
                type="text"
                required
                minLength={5}
                maxLength={280}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
            </div>

            <div>
              <label
                htmlFor="suggest-neighborhood"
                className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Bairro *
              </label>
              <input
                id="suggest-neighborhood"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="Ex.: Centro"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="suggest-city"
                  className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Cidade *
                </label>
                <input
                  id="suggest-city"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                />
              </div>
              <div>
                <label
                  htmlFor="suggest-state"
                  className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  UF *
                </label>
                <input
                  id="suggest-state"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="suggest-reference"
                className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Referência de localização (opcional)
              </label>
              <input
                id="suggest-reference"
                type="text"
                maxLength={240}
                value={locationReference}
                onChange={(e) => setLocationReference(e.target.value)}
                placeholder="Ex.: Próximo à Praça Central"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
            </div>

            <div className="sm:col-span-2 p-3.5 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-base">
                  Coordenadas geográficas (opcional)
                </span>
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={isLocating}
                  className="px-3 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-[11px] font-bold text-ink-accent inline-flex items-center gap-1"
                >
                  <Navigation className="w-3 h-3" />
                  <span>{isLocating ? "Obtendo..." : "Usar minha localização"}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="suggest-lat"
                    className="block text-[11px] font-bold text-ink-muted mb-1"
                  >
                    Latitude
                  </label>
                  <input
                    id="suggest-lat"
                    type="text"
                    inputMode="decimal"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="-6.81136"
                    className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-subtle text-xs text-ink-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor="suggest-lon"
                    className="block text-[11px] font-bold text-ink-muted mb-1"
                  >
                    Longitude
                  </label>
                  <input
                    id="suggest-lon"
                    type="text"
                    inputMode="decimal"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="-35.07543"
                    className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-subtle text-xs text-ink-base"
                  />
                </div>
              </div>

              {hasAnyCoordInput && (
                <label className="flex items-start gap-2 text-xs text-ink-base cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={confirmCoords}
                    onChange={(e) => setConfirmCoords(e.target.checked)}
                    className="mt-0.5 rounded border-edge-strong"
                  />
                  <span>Confirmo que as coordenadas informadas pertencem ao local sugerido.</span>
                </label>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="suggest-notes"
                className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Observações para verificação (opcional)
              </label>
              <textarea
                id="suggest-notes"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Recebe pilhas, baterias e carregadores durante horário comercial"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-edge-subtle">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2.5 rounded-xl bg-surface-muted border border-edge-subtle text-xs font-bold text-ink-base"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs font-bold shadow-sm disabled:opacity-60"
            >
              {isSubmitting ? "Enviando..." : "Enviar sugestão para análise"}
            </button>
          </div>
        </form>
      )}
    </AccessibleModal>
  );
};

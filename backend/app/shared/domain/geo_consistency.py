from __future__ import annotations

import math
import unicodedata

_KNOWN_CITY_CENTERS: dict[tuple[str, str], tuple[float, float, str]] = {
    ("rio tinto", "PB"): (-6.81136, -35.07543, "Rio Tinto/PB"),
    ("mamanguape", "PB"): (-6.8337, -35.1213, "Mamanguape/PB"),
    ("marcacao", "PB"): (-6.77, -35.015, "Marcação/PB"),
    ("baia da traicao", "PB"): (-6.6912, -34.9371, "Baía da Traição/PB"),
    ("capim", "PB"): (-6.9166, -35.1675, "Capim/PB"),
    ("joao pessoa", "PB"): (-7.1151, -34.8611, "João Pessoa/PB"),
    ("recife", "PE"): (-8.0476, -34.877, "Recife/PE"),
}

_STATE_BOUNDS: dict[str, tuple[float, float, float, float]] = {
    "PB": (-8.35, -5.95, -38.85, -34.70),
    "PE": (-9.55, -7.10, -41.40, -34.75),
}

_MAX_CITY_DISTANCE_KM = 35.0


def normalize_geo_text(value: str) -> str:
    """Remove acentos e normaliza espaços/caixa para comparações regionais seguras."""
    decomposed = unicodedata.normalize("NFKD", value.strip())
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(stripped.casefold().split())


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calcula distância geodésica aproximada em quilômetros entre dois pontos WGS84."""
    r_km = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r_km * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def detect_geo_address_inconsistency(
    *,
    city: str,
    state: str,
    latitude: float | None,
    longitude: float | None,
) -> str | None:
    """Sinaliza inconsistência regional evidente sem geocodificar nem alterar coordenadas."""
    if latitude is None or longitude is None:
        return None

    state_code = state.strip().upper()
    city_key = (normalize_geo_text(city), state_code)

    if city_key in _KNOWN_CITY_CENTERS:
        ref_lat, ref_lon, label = _KNOWN_CITY_CENTERS[city_key]
        dist_km = haversine_km(latitude, longitude, ref_lat, ref_lon)
        if dist_km > _MAX_CITY_DISTANCE_KM:
            return (
                f"As coordenadas atuais ({latitude:.5f}, {longitude:.5f}) ficam a cerca de "
                f"{round(dist_km)} km da referência urbana de {label}. "
                "Revise via 'Corrigir localização'."
            )

    bounds = _STATE_BOUNDS.get(state_code)
    if bounds is not None:
        min_lat, max_lat, min_lon, max_lon = bounds
        in_state_bounds = min_lat <= latitude <= max_lat and min_lon <= longitude <= max_lon
        if not in_state_bounds:
            return (
                f"As coordenadas atuais ({latitude:.5f}, {longitude:.5f}) parecem estar fora "
                f"da faixa geográfica esperada para {state_code}. "
                "Revise via 'Corrigir localização'."
            )

    # Caso específico litoral PB vs PE: coordenadas abaixo de -7.60 no litoral leste são PE
    if state_code == "PB" and latitude < -7.60 and longitude > -35.50:
        return (
            f"As coordenadas atuais ({latitude:.5f}, {longitude:.5f}) apontam para região ao sul "
            "da divisa litorânea da PB (ex.: Pernambuco). Revise via 'Corrigir localização'."
        )

    return None

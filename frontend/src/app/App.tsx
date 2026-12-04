import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ApiError, fetchApiReadiness } from "../api/client";
import { AccountModal } from "../features/auth/components/AccountModal";
import { AuthModal } from "../features/auth/components/AuthModal";
import { ProtectedRoute, type SessionStatus } from "../features/auth/components/ProtectedRoute";
import { logoutUser, restoreSessionIfPresent } from "../features/auth/services/authService";
import { ManagementPreviewSection } from "../features/capacity/components/ManagementPreviewSection";
import { AdminPage } from "../features/capacity/pages/AdminPage";
import { ManagerPage } from "../features/capacity/pages/ManagerPage";
import { CallToActionSection } from "../features/education/components/CallToActionSection";
import { EducationSection } from "../features/education/components/EducationSection";
import { HowItWorksSection } from "../features/education/components/HowItWorksSection";
import { MaterialsSection } from "../features/education/components/MaterialsSection";
import { SDGSection } from "../features/education/components/SDGSection";
import { DisposalSection } from "../features/registry/components/DisposalSection";
import { ImpactSection } from "../features/registry/components/ImpactSection";
import { CitizenHistoryPage } from "../features/registry/pages/CitizenHistoryPage";
import { CollectionPointsSection } from "../features/search/components/CollectionPointsSection";
import { HeroSection } from "../features/search/components/HeroSection";
import { PointSuggestionModal } from "../features/search/components/PointSuggestionModal";
import { searchCollectionPointsPage } from "../features/search/services/searchService";
import { useMaterialsCatalog } from "../shared/catalog/useMaterialsCatalog";
import { DemoBanner, type HealthState } from "../shared/components/DemoBanner";
import { Footer } from "../shared/components/Footer";
import { Header } from "../shared/components/Header";
import { NotFoundPage } from "../shared/components/NotFoundPage";
import { isDemoModeEnabled } from "../shared/config/dataMode";
import {
  DEFAULT_REGION,
  JOAO_PESSOA_REGION,
  REGIONAL_PRESET_CENTERS,
  type RegionalPresetCenter,
} from "../shared/config/regionConfig";
import {
  type AuthenticatedUser,
  type GeoCoordinates,
  type PointSearchFilters,
  type PublicCollectionPoint,
  type SearchCenterReference,
} from "../shared/types/domain";

const INITIAL_FILTERS: PointSearchFilters = {
  locationQuery: "",
  materialId: undefined,
  materialType: "all",
  radiusKm: DEFAULT_REGION.defaultRadiusKm,
  availability: "ALL",
  onlyAvailable: false,
  onlyFree: false,
};

const INITIAL_CENTER: SearchCenterReference = {
  latitude: DEFAULT_REGION.latitude,
  longitude: DEFAULT_REGION.longitude,
  label: DEFAULT_REGION.name,
  isDefaultRegion: true,
};

export const AppRoutes: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const demoMode = isDemoModeEnabled();
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });

  const [points, setPoints] = useState<PublicCollectionPoint[]>([]);
  const [totalResults, setTotalResults] = useState<number>(0);
  const { materials } = useMaterialsCatalog();
  const [searchCenter, setSearchCenter] = useState<SearchCenterReference>(INITIAL_CENTER);
  const [activeRegion, setActiveRegion] = useState<RegionalPresetCenter | null>(
    REGIONAL_PRESET_CENTERS[0]
  );
  const [isLoadingPoints, setIsLoadingPoints] = useState<boolean>(true);
  const [pointsError, setPointsError] = useState<string | null>(null);

  const [filters, setFilters] = useState<PointSearchFilters>(INITIAL_FILTERS);
  const [userCoords, setUserCoords] = useState<GeoCoordinates | null>(null);
  const [suggestionModalOpen, setSuggestionModalOpen] = useState(false);
  const [impactRefreshKey, setImpactRefreshKey] = useState(0);
  const [targetPointForDisposal, setTargetPointForDisposal] =
    useState<PublicCollectionPoint | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("loading");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const previousPathnameRef = useRef<string>(location.pathname);
  const catalogNeedsRefreshRef = useRef<boolean>(false);

  const loadPoints = useCallback(
    async (
      currentFilters: PointSearchFilters,
      coords: GeoCoordinates | null,
      regionPreset: RegionalPresetCenter | null,
      signal?: AbortSignal
    ) => {
      setIsLoadingPoints(true);
      setPointsError(null);
      const effectiveCoords: GeoCoordinates = coords ?? {
        latitude: regionPreset?.latitude ?? DEFAULT_REGION.latitude,
        longitude: regionPreset?.longitude ?? DEFAULT_REGION.longitude,
      };
      try {
        const result = await searchCollectionPointsPage(currentFilters, effectiveCoords, signal);
        setPoints(result.items);
        setTotalResults(result.total);
        setSearchCenter({
          ...result.center,
          label: coords
            ? "Sua localização atual"
            : regionPreset?.label || result.center.label,
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os pontos de coleta.";
        setPoints([]);
        setTotalResults(0);
        setPointsError(message);
      } finally {
        setIsLoadingPoints(false);
      }
    },
    []
  );

  const loadSession = useCallback(async (signal?: AbortSignal) => {
    setSessionStatus("loading");
    setSessionError(null);
    try {
      const user = await restoreSessionIfPresent(signal);
      if (signal?.aborted) {
        return;
      }
      if (user) {
        setCurrentUser(user);
        setSessionStatus("authenticated");
      } else {
        setCurrentUser(null);
        setSessionStatus("unauthenticated");
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof ApiError && err.code === "REQUEST_ABORTED")) {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "Não foi possível verificar sua sessão no momento.";
      // Navegação pública permanece disponível mesmo se sessão ou API estiver indisponível
      setCurrentUser(null);
      setSessionStatus("error");
      setSessionError(message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchApiReadiness(controller.signal)
      .then((data) => setHealth({ kind: "ready", data }))
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Não foi possível verificar a disponibilidade da API.";
        setHealth({ kind: "error", message });
      });

    void loadPoints(INITIAL_FILTERS, null, REGIONAL_PRESET_CENTERS[0], controller.signal);
    void loadSession(controller.signal);

    return () => controller.abort();
  }, [loadPoints, loadSession]);

  useEffect(() => {
    const previousPath = previousPathnameRef.current;
    previousPathnameRef.current = location.pathname;
    const cameFromWorkspace = previousPath === "/admin" || previousPath === "/gestor";
    if (location.pathname === "/" && (cameFromWorkspace || catalogNeedsRefreshRef.current)) {
      catalogNeedsRefreshRef.current = false;
      void loadPoints(filters, userCoords, activeRegion);
    }
  }, [location.pathname, filters, userCoords, activeRegion, loadPoints]);

  const handleOpenAuth = useCallback(() => {
    setAuthModalOpen(true);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setCurrentUser(null);
      setSessionStatus("unauthenticated");
      setSessionError(null);
      setAccountModalOpen(false);
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
    }
  }, [location.pathname, navigate]);

  const handleHeroSearch = (searchData: {
    locationQuery: string;
    materialId: string;
    radiusKm: number;
  }) => {
    const matchedMat = materials.find((m) => m.id === searchData.materialId);
    const updated: PointSearchFilters = {
      ...filters,
      locationQuery: searchData.locationQuery,
      materialId: searchData.materialId === "all" ? undefined : searchData.materialId,
      materialType: matchedMat ? matchedMat.name : "all",
      radiusKm: searchData.radiusKm,
    };
    setFilters(updated);
    void loadPoints(updated, userCoords, activeRegion);
  };

  const handleSelectRegionPreset = (preset: RegionalPresetCenter) => {
    setUserCoords(null);
    setActiveRegion(preset);
    const updated: PointSearchFilters = { ...filters, locationQuery: "" };
    setFilters(updated);
    void loadPoints(updated, null, preset);
  };

  const handleLocateUser = (coords: GeoCoordinates) => {
    setUserCoords(coords);
    setActiveRegion(null);
    // Separa explicitamente coordenadas geográficas de filtro textual
    const updated: PointSearchFilters = {
      ...filters,
      locationQuery: "",
    };
    setFilters(updated);
    void loadPoints(updated, coords, null);
  };

  const handleClearLocation = () => {
    setUserCoords(null);
    const defaultPreset = REGIONAL_PRESET_CENTERS[0];
    setActiveRegion(defaultPreset);
    void loadPoints(filters, null, defaultPreset);
  };

  const handleFilterChange = (newFilters: PointSearchFilters) => {
    setFilters(newFilters);
    void loadPoints(newFilters, userCoords, activeRegion);
  };

  const handleResetAll = () => {
    setUserCoords(null);
    const defaultPreset = REGIONAL_PRESET_CENTERS[0];
    setActiveRegion(defaultPreset);
    setFilters(INITIAL_FILTERS);
    void loadPoints(INITIAL_FILTERS, null, defaultPreset);
  };

  const handleSearchInJoaoPessoa = () => {
    setUserCoords(null);
    setActiveRegion(JOAO_PESSOA_REGION);
    const updated: PointSearchFilters = {
      ...filters,
      locationQuery: "",
    };
    setFilters(updated);
    void loadPoints(updated, null, JOAO_PESSOA_REGION);
  };

  const handleFilterByMaterialFromGuide = (materialName: string) => {
    const matched = materials.find(
      (m) => m.name.toLowerCase() === materialName.trim().toLowerCase()
    );
    const updated: PointSearchFilters = {
      ...filters,
      materialId: matched?.id,
      materialType: materialName,
    };
    setFilters(updated);
    void loadPoints(updated, userCoords, activeRegion);
  };

  const homePage = (
    <div className="min-h-screen flex flex-col bg-surface-page text-ink-base">
      <DemoBanner demoMode={demoMode} health={health} />
      <Header
        currentUser={currentUser}
        onOpenAuth={handleOpenAuth}
        onOpenAccount={() => setAccountModalOpen(true)}
        onLogout={handleLogout}
      />

      <main id="conteudo-principal" className="flex-grow" tabIndex={-1}>
        <HeroSection
          locationQuery={filters.locationQuery}
          materialId={filters.materialId || "all"}
          radiusKm={filters.radiusKm ?? DEFAULT_REGION.defaultRadiusKm}
          materials={materials}
          userCoords={userCoords}
          activeRegion={activeRegion}
          onSearch={handleHeroSearch}
          onSelectRegionPreset={handleSelectRegionPreset}
          onLocateUser={handleLocateUser}
          onClearLocation={handleClearLocation}
        />

        <CollectionPointsSection
          points={points}
          totalResults={totalResults}
          materials={materials}
          searchCenter={searchCenter}
          activeRegionId={activeRegion?.id}
          isLoading={isLoadingPoints}
          errorMessage={pointsError}
          filters={filters}
          onFilterChange={handleFilterChange}
          onSearchInJoaoPessoa={handleSearchInJoaoPessoa}
          onResetAll={handleResetAll}
          onOpenSuggestionModal={() => setSuggestionModalOpen(true)}
          userCoords={userCoords}
          onOpenDisposalForPoint={(pt) => {
            setTargetPointForDisposal(pt);
            const target = document.getElementById("meu-impacto");
            if (target && typeof target.scrollIntoView === "function") {
              target.scrollIntoView({ behavior: "smooth" });
            }
          }}
        />

        <HowItWorksSection />

        <MaterialsSection
          materials={materials}
          onFilterByMaterial={handleFilterByMaterialFromGuide}
        />

        <EducationSection />

        <DisposalSection
          points={points}
          materials={materials}
          currentUser={currentUser}
          preSelectedPoint={targetPointForDisposal}
          onDisposalRecorded={() => setImpactRefreshKey((k) => k + 1)}
        />

        <ImpactSection refreshKey={impactRefreshKey} />

        <ManagementPreviewSection currentUser={currentUser} onOpenAuth={handleOpenAuth} />

        <SDGSection />

        <CallToActionSection
          onScrollToPoints={() => {
            const target = document.getElementById("pontos-de-coleta");
            if (target && typeof target.scrollIntoView === "function") {
              target.scrollIntoView({ behavior: "smooth" });
            }
          }}
          onScrollToDisposal={() => {
            const target = document.getElementById("meu-impacto");
            if (target && typeof target.scrollIntoView === "function") {
              target.scrollIntoView({ behavior: "smooth" });
            }
          }}
        />
      </main>

      <Footer />
    </div>
  );

  return (
    <>
      <Routes>
        <Route path="/" element={homePage} />
        <Route
          path="/historico"
          element={
            <ProtectedRoute
              allowedRoles={["CITIZEN"]}
              sessionStatus={sessionStatus}
              currentUser={currentUser}
              sessionError={sessionError}
              onRetrySession={() => {
                void loadSession();
              }}
              onOpenAuth={handleOpenAuth}
            >
              {currentUser ? (
                <CitizenHistoryPage
                  currentUser={currentUser}
                  onOpenAccount={() => setAccountModalOpen(true)}
                  onLogout={handleLogout}
                />
              ) : null}
            </ProtectedRoute>
          }
        />
        <Route
          path="/gestor"
          element={
            <ProtectedRoute
              allowedRoles={["POINT_MANAGER"]}
              sessionStatus={sessionStatus}
              currentUser={currentUser}
              sessionError={sessionError}
              onRetrySession={() => {
                void loadSession();
              }}
              onOpenAuth={handleOpenAuth}
            >
              {currentUser ? (
                <ManagerPage
                  currentUser={currentUser}
                  onOpenAccount={() => setAccountModalOpen(true)}
                  onLogout={handleLogout}
                />
              ) : null}
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute
              allowedRoles={["ADMIN"]}
              sessionStatus={sessionStatus}
              currentUser={currentUser}
              sessionError={sessionError}
              onRetrySession={() => {
                void loadSession();
              }}
              onOpenAuth={handleOpenAuth}
            >
              {currentUser ? (
                <AdminPage
                  currentUser={currentUser}
                  onOpenAccount={() => setAccountModalOpen(true)}
                  onLogout={handleLogout}
                  onPublicCatalogChanged={() => {
                    catalogNeedsRefreshRef.current = true;
                  }}
                />
              ) : null}
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
          setSessionStatus("authenticated");
          setSessionError(null);
          if (user.role === "POINT_MANAGER") {
            navigate("/gestor");
          } else if (user.role === "ADMIN") {
            navigate("/admin");
          } else if (location.pathname !== "/") {
            navigate("/");
          }
        }}
      />

      <AccountModal
        isOpen={accountModalOpen}
        user={currentUser}
        onClose={() => setAccountModalOpen(false)}
        onLogout={handleLogout}
        onAccountDeleted={() => {
          setCurrentUser(null);
          setSessionStatus("unauthenticated");
          setSessionError(null);
          if (location.pathname !== "/") {
            navigate("/", { replace: true });
          }
        }}
      />

      <PointSuggestionModal
        isOpen={suggestionModalOpen}
        onClose={() => setSuggestionModalOpen(false)}
      />
    </>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <AppRoutes />
  </BrowserRouter>
);

export default App;

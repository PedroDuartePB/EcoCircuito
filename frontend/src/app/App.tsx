import React, { useCallback, useEffect, useState } from "react";
import { ApiError, fetchApiReadiness } from "../api/client";
import { AccountModal } from "../features/auth/components/AccountModal";
import { AuthModal, type AuthAudience } from "../features/auth/components/AuthModal";
import { logoutUser, restoreSessionIfPresent } from "../features/auth/services/authService";
import { ManagementPreviewSection } from "../features/capacity/components/ManagementPreviewSection";
import { CallToActionSection } from "../features/education/components/CallToActionSection";
import { EducationSection } from "../features/education/components/EducationSection";
import { HowItWorksSection } from "../features/education/components/HowItWorksSection";
import { MaterialsSection } from "../features/education/components/MaterialsSection";
import { SDGSection } from "../features/education/components/SDGSection";
import { DisposalSection } from "../features/registry/components/DisposalSection";
import { ImpactSection } from "../features/registry/components/ImpactSection";
import { CollectionPointsSection } from "../features/search/components/CollectionPointsSection";
import { HeroSection } from "../features/search/components/HeroSection";
import { searchCollectionPoints } from "../features/search/services/searchService";
import { DemoBanner, type HealthState } from "../shared/components/DemoBanner";
import { Footer } from "../shared/components/Footer";
import { Header } from "../shared/components/Header";
import { isDemoModeEnabled } from "../shared/config/dataMode";
import {
  type AuthenticatedUser,
  type GeoCoordinates,
  type PointSearchFilters,
  type PublicCollectionPoint,
} from "../shared/types/domain";

const INITIAL_FILTERS: PointSearchFilters = {
  locationQuery: "",
  materialType: "all",
  onlyAvailable: false,
  onlyFree: false,
};

export const App: React.FC = () => {
  const demoMode = isDemoModeEnabled();
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });

  const [points, setPoints] = useState<PublicCollectionPoint[]>([]);
  const [isLoadingPoints, setIsLoadingPoints] = useState<boolean>(true);
  const [pointsError, setPointsError] = useState<string | null>(null);

  const [filters, setFilters] = useState<PointSearchFilters>(INITIAL_FILTERS);
  const [userCoords, setUserCoords] = useState<GeoCoordinates | null>(null);
  const [targetPointForDisposal, setTargetPointForDisposal] =
    useState<PublicCollectionPoint | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authAudience, setAuthAudience] = useState<AuthAudience>("citizen");
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const loadPoints = useCallback(
    async (
      currentFilters: PointSearchFilters,
      coords: GeoCoordinates | null,
      signal?: AbortSignal
    ) => {
      setIsLoadingPoints(true);
      setPointsError(null);
      try {
        const results = await searchCollectionPoints(currentFilters, coords, signal);
        setPoints(results);
      } catch (err) {
        if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os pontos de coleta.";
        setPoints([]);
        setPointsError(message);
      } finally {
        setIsLoadingPoints(false);
      }
    },
    []
  );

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

    void loadPoints(INITIAL_FILTERS, null, controller.signal);
    restoreSessionIfPresent(controller.signal)
      .then((user) => setCurrentUser(user))
      .catch(() => {
        // Navegação pública permanece disponível mesmo se sessão ou API estiver indisponível
        setCurrentUser(null);
      });

    return () => controller.abort();
  }, [loadPoints]);

  const handleOpenAuth = useCallback((audience: AuthAudience) => {
    setAuthAudience(audience);
    setAuthModalOpen(true);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setCurrentUser(null);
      setAccountModalOpen(false);
    }
  }, []);

  const handleHeroSearch = (searchData: { locationQuery: string; materialType: string }) => {
    const updated: PointSearchFilters = {
      ...filters,
      locationQuery: searchData.locationQuery,
      materialType: searchData.materialType,
    };
    setFilters(updated);
    void loadPoints(updated, userCoords);
  };

  const handleLocateUser = (coords: GeoCoordinates) => {
    setUserCoords(coords);
    // Separa explicitamente coordenadas geográficas de filtro textual
    const updated: PointSearchFilters = {
      ...filters,
      locationQuery: "",
    };
    setFilters(updated);
    void loadPoints(updated, coords);
  };

  const handleClearLocation = () => {
    setUserCoords(null);
    void loadPoints(filters, null);
  };

  const handleFilterChange = (newFilters: PointSearchFilters) => {
    setFilters(newFilters);
    void loadPoints(newFilters, userCoords);
  };

  const handleResetAll = () => {
    setUserCoords(null);
    setFilters(INITIAL_FILTERS);
    void loadPoints(INITIAL_FILTERS, null);
  };

  const handleFilterByMaterialFromGuide = (materialName: string) => {
    const updated: PointSearchFilters = {
      ...filters,
      materialType: materialName,
    };
    setFilters(updated);
    void loadPoints(updated, userCoords);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-page text-ink-base">
      <DemoBanner demoMode={demoMode} health={health} />
      <Header
        currentUser={currentUser}
        onOpenCitizenAuth={() => handleOpenAuth("citizen")}
        onOpenManagerAuth={() => handleOpenAuth("manager")}
        onOpenAccount={() => setAccountModalOpen(true)}
        onLogout={handleLogout}
      />

      <main id="conteudo-principal" className="flex-grow" tabIndex={-1}>
        <HeroSection
          locationQuery={filters.locationQuery}
          materialType={filters.materialType}
          userCoords={userCoords}
          onSearch={handleHeroSearch}
          onLocateUser={handleLocateUser}
          onClearLocation={handleClearLocation}
        />

        <CollectionPointsSection
          points={points}
          isLoading={isLoadingPoints}
          errorMessage={pointsError}
          filters={filters}
          onFilterChange={handleFilterChange}
          onResetAll={handleResetAll}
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

        <MaterialsSection onFilterByMaterial={handleFilterByMaterialFromGuide} />

        <EducationSection />

        <DisposalSection points={points} preSelectedPoint={targetPointForDisposal} />

        <ImpactSection />

        <ManagementPreviewSection
          currentUser={currentUser}
          onOpenManagerAuth={() => handleOpenAuth("manager")}
        />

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

      <AuthModal
        isOpen={authModalOpen}
        audience={authAudience}
        onAudienceChange={setAuthAudience}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(user) => setCurrentUser(user)}
      />

      <AccountModal
        isOpen={accountModalOpen}
        user={currentUser}
        onClose={() => setAccountModalOpen(false)}
        onLogout={handleLogout}
        onAccountDeleted={() => setCurrentUser(null)}
      />
    </div>
  );
};

export default App;

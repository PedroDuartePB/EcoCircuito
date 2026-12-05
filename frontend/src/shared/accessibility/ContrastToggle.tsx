import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

const CONTRAST_STORAGE_KEY = "ecocircuito_high_contrast";

interface ContrastToggleProps {
  compact?: boolean;
}

export function ContrastToggle({ compact = false }: ContrastToggleProps) {
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CONTRAST_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (highContrast) {
      root.setAttribute("data-contrast", "high");
    } else {
      root.removeAttribute("data-contrast");
    }
    try {
      window.localStorage.setItem(CONTRAST_STORAGE_KEY, String(highContrast));
    } catch {
      // Ignora falhas de armazenamento local em modo restrito
    }
  }, [highContrast]);

  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-edge-strong bg-surface-subtle text-ink-base hover:bg-surface-muted transition-colors"
      aria-pressed={highContrast}
      aria-label={highContrast ? "Desativar alto contraste" : "Ativar alto contraste"}
      title={highContrast ? "Desativar alto contraste" : "Ativar alto contraste"}
      onClick={() => setHighContrast((prev) => !prev)}
    >
      {highContrast ? (
        <Sun className="w-4 h-4 text-ink-accent shrink-0" />
      ) : (
        <Moon className="w-4 h-4 shrink-0" />
      )}
      {!compact && (
        <span>{highContrast ? "Alto contraste: ativado" : "Ativar alto contraste"}</span>
      )}
    </button>
  );
}

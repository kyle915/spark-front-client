import {
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { APIProvider, APIProviderContext } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";
import { directionsUrl, isPlottable, type LatLng } from "./mapFit";

// eslint-disable-next-line react-refresh/only-export-components
export const SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS = ["gmp_git_agentskills_v1"];

// eslint-disable-next-line react-refresh/only-export-components
export const SPARK_GOOGLE_MAPS_LIBRARIES: ("marker")[] = ["marker"];

// eslint-disable-next-line react-refresh/only-export-components
export function getGoogleMapsApiKey(): string | undefined {
  const raw = (import.meta as { env?: { VITE_GOOGLE_MAPS_API_KEY?: string } })
    .env?.VITE_GOOGLE_MAPS_API_KEY;
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  return trimmed.length > 0 ? trimmed : undefined;
}

type AuthFailureWindow = Window & { gm_authFailure?: () => void };

const authFailureListeners = new Set<() => void>();
let globalAuthFailed = false;
let installedDispatcher: (() => void) | null = null;
let originalAuthFailure: (() => void) | undefined;

// eslint-disable-next-line react-refresh/only-export-components
export function resetMapsAuthFailureForTesting(): void {
  globalAuthFailed = false;
  if (typeof window !== "undefined" && installedDispatcher) {
    const w = window as unknown as AuthFailureWindow;
    if (w.gm_authFailure === installedDispatcher) {
      w.gm_authFailure = originalAuthFailure;
    }
  }
  authFailureListeners.clear();
  installedDispatcher = null;
  originalAuthFailure = undefined;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMapsAuthFailure(): boolean {
  const [failed, setFailed] = useState(() => globalAuthFailed);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as unknown as AuthFailureWindow;

    if (!installedDispatcher) {
      originalAuthFailure =
        typeof w.gm_authFailure === "function" ? w.gm_authFailure : undefined;
      installedDispatcher = () => {
        globalAuthFailed = true;
        originalAuthFailure?.();
        for (const listener of Array.from(authFailureListeners)) {
          listener();
        }
      };
      w.gm_authFailure = installedDispatcher;
    } else if (w.gm_authFailure !== installedDispatcher) {
      originalAuthFailure =
        typeof w.gm_authFailure === "function" ? w.gm_authFailure : undefined;
      w.gm_authFailure = installedDispatcher;
    }

    const onFail = () => setFailed(true);
    authFailureListeners.add(onFail);
    if (globalAuthFailed) {
      setFailed(true);
    }

    return () => {
      authFailureListeners.delete(onFail);
      if (authFailureListeners.size === 0 && installedDispatcher) {
        if (w.gm_authFailure === installedDispatcher) {
          w.gm_authFailure = originalAuthFailure;
        }
        installedDispatcher = null;
        originalAuthFailure = undefined;
      }
    };
  }, []);

  return failed;
}

export function SparkMapProvider({
  apiKey,
  children,
}: {
  apiKey: string;
  children: ReactNode;
}) {
  const existingProvider = useContext(APIProviderContext);
  if (existingProvider !== null) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={apiKey} libraries={SPARK_GOOGLE_MAPS_LIBRARIES}>
      {children}
    </APIProvider>
  );
}

export type SparkMapFallbackProps = {
  label?: string | null;
  address?: string | null;
  coordinates?: LatLng | null;
  message?: string;
  authFailed?: boolean;
  className?: string;
  style?: CSSProperties;
};

export function SparkMapFallback({
  label,
  address,
  coordinates,
  message,
  authFailed = false,
  className = "h-64 w-full",
  style,
}: SparkMapFallbackProps) {
  const hasCoords =
    Boolean(coordinates) && isPlottable(coordinates?.lat, coordinates?.lng);

  const defaultMessage = authFailed
    ? "Google rejected this site's Maps key, so the map preview is unavailable. An admin needs to allow this origin on the Maps key in Google Cloud."
    : "Map preview unavailable: no Google Maps key is configured for this build.";

  return (
    <div
      role="region"
      aria-label={label ? `Map fallback for ${label}` : "Map preview unavailable"}
      className={`flex flex-col items-center justify-center gap-2 px-5 py-6 text-center bg-base-200/80 text-base-content ${className}`}
      style={style}
    >
      <div className="flex items-center justify-center w-9 h-9 rounded-full bg-base-300/80 text-base-content/75">
        <MapPin className="w-4 h-4" aria-hidden="true" />
      </div>

      {label ? (
        <p className="text-sm font-semibold text-base-content m-0">{label}</p>
      ) : null}

      {address ? (
        <p className="text-xs text-base-content/75 max-w-sm m-0">{address}</p>
      ) : null}

      <p className="text-xs text-base-content/70 max-w-sm m-0">
        {message ?? defaultMessage}
      </p>

      {hasCoords && coordinates ? (
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs">
          <span className="font-mono text-base-content/70">
            {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
          </span>
          <a
            href={directionsUrl(coordinates)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline text-primary hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            Open in Google Maps
          </a>
        </div>
      ) : null}
    </div>
  );
}

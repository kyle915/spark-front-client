import { useEffect, useRef, useState } from "react";
import {
  shortTenantName,
  tenantInitials,
  tenantLogoCandidates,
  tenantLogoPlate,
  type TenantLogoInput,
} from "./tenantLogo";

type TenantLogoProps = TenantLogoInput & {
  active?: boolean;
  /** `chip` is the 20×20 sidebar mark. `header` is a full-color form header mark. */
  variant?: "chip" | "header";
  /** Header fallback text: `dark` for spark-form chrome, `light` for cream check-in. */
  tone?: "dark" | "light";
  /** What a header without artwork shows: initials, or the readable name. */
  fallback?: "initials" | "name";
};

/**
 * Tenant mark. API `image` / `logoUrl` first, official fallback second.
 * Chip: 20×20 on a light plate for the dark sidebar. Header: full-color
 * header-sized mark (no invert) so it reads on a white form page.
 */
export function TenantLogo({
  active = false,
  variant = "chip",
  tone = "dark",
  fallback = "initials",
  ...input
}: TenantLogoProps) {
  const candidates = tenantLogoCandidates(input);
  const firstCandidate = candidates[0];
  const secondCandidate = candidates[1];
  const [index, setIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setIndex(0);
    setLoadedSrc(null);
    setBrokenSrc(null);
  }, [firstCandidate, secondCandidate, input.name, input.image, input.logoUrl]);

  const src = candidates[index] ?? null;

  useEffect(() => {
    if (!src) return;
    const el = imgRef.current;
    if (!el || !el.complete) return;
    if (el.naturalWidth === 0) {
      setLoadedSrc((prev) => (prev === src ? null : prev));
      setBrokenSrc(src);
      setIndex((i) => (candidates[i] === src && i < candidates.length ? i + 1 : i));
    } else {
      setBrokenSrc(null);
      setLoadedSrc(src);
    }
  }, [src, candidates]);

  const label = shortTenantName(input.name);
  const api = (input.logoUrl ?? input.image)?.trim() ?? "";
  const usingOfficialFallback = !api || src !== api;
  const plate = tenantLogoPlate(input, usingOfficialFallback);
  const isBroken = Boolean(src) && brokenSrc === src;
  const isLoaded = Boolean(src) && loadedSrc === src && !isBroken;
  const handleLoad = (loadedUrl: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (e.currentTarget.naturalWidth > 0) {
      setBrokenSrc(null);
      setLoadedSrc(loadedUrl);
    } else {
      setLoadedSrc((prev) => (prev === loadedUrl ? null : prev));
      setBrokenSrc(loadedUrl);
      setIndex((i) => (candidates[i] === loadedUrl && i < candidates.length ? i + 1 : i));
    }
  };
  const handleError = (failedUrl: string) => {
    setLoadedSrc((prev) => (prev === failedUrl ? null : prev));
    setBrokenSrc(failedUrl);
    setIndex((i) => (candidates[i] === failedUrl && i < candidates.length ? i + 1 : i));
  };
  const showFallback = !src || (isBroken && index + 1 >= candidates.length);

  if (variant === "header") {
    if (showFallback) {
      const headerInitials =
        fallback === "initials" ? tenantInitials(input.name) : null;
      return (
        <span
          className="h-9 px-1 text-sm font-semibold inline-flex items-center shrink-0"
          style={{ color: tone === "light" ? "#171a1c" : "var(--spark-text)" }}
          title={label}
        >
          {headerInitials || label}
        </span>
      );
    }

    return (
      <span
        className={[
          "h-9 max-w-[10rem] px-2 rounded-md overflow-hidden shrink-0 flex items-center justify-center",
          isLoaded && !isBroken
            ? plate === "dark"
              ? "bg-black"
              : "bg-white"
            : "bg-transparent",
        ].join(" ")}
        style={
          isLoaded && !isBroken
            ? {
                boxShadow:
                  "inset 0 0 0 1px rgba(var(--spark-ink-rgb, 20, 22, 15), 0.12)",
              }
            : undefined
        }
      >
        <img
          key={src}
          ref={imgRef}
          src={src}
          alt={label}
          referrerPolicy="no-referrer"
          className="h-7 w-auto max-w-[9rem] object-contain bg-transparent"
          onLoad={handleLoad(src)}
          onError={() => handleError(src)}
        />
      </span>
    );
  }

  const initials = tenantInitials(input.name);

  if (showFallback) {
    return (
      <span
        className={[
          "w-5 h-5 rounded-md text-xs font-semibold flex items-center justify-center shrink-0",
          active
            ? "bg-primary/25 text-primary"
            : "bg-base-300 text-base-content/65",
        ].join(" ")}
        style={{
          boxShadow: "inset 0 0 0 1px rgba(var(--spark-ink-rgb, 255, 255, 255), 0.14)",
        }}
        aria-hidden
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      className={[
        "w-5 h-5 rounded-md overflow-hidden shrink-0 flex items-center justify-center",
        isLoaded && !isBroken
          ? plate === "dark"
            ? "bg-black"
            : "bg-white/95"
          : "bg-transparent",
      ].join(" ")}
      style={
        isLoaded && !isBroken
          ? {
              boxShadow:
                "inset 0 0 0 1px rgba(var(--spark-ink-rgb, 255, 255, 255), 0.14)",
            }
          : undefined
      }
    >
      <img
        key={src}
        ref={imgRef}
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain bg-transparent"
        onLoad={handleLoad(src)}
        onError={() => handleError(src)}
      />
    </span>
  );
}

export default TenantLogo;

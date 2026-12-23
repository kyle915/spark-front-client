import { Navigate, useLocation } from "react-router";
import { useLayoutEffect, type ReactElement } from "react";
import { useAuthStore } from "@/store/authStore";
import { holdAppearance } from "@/theme/appearance";

interface PrivateRouteProps {
  component: ReactElement;
}

function readStoredToken(): string | null {
  if (typeof localStorage === "undefined" || typeof localStorage.getItem !== "function") {
    return null;
  }
  try {
    const raw = localStorage.getItem("@token");
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "null" || trimmed === "undefined") {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

const PrivateRoute = ({ component }: PrivateRouteProps) => {
  const location = useLocation();
  const storeToken = useAuthStore((s) => s.token);
  const jwtToken = storeToken ?? readStoredToken();
  const isAuth = Boolean(jwtToken);

  // Before the paint, so nothing signed-in is drawn dark and then fades.
  useLayoutEffect(() => (isAuth ? holdAppearance() : undefined), [isAuth]);

  if (isAuth) {
    return component;
  }
  return <Navigate to="/login" state={{ from: location }} replace />;
};

export default PrivateRoute;

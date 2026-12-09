import { useEffect } from "react";
import Alert from "@/shared/Alert";
import ErrorBoundary from "@/components/ErrorBoundary";
import AppRouter from "@routes/AppRouter";
import { GoogleAuthProvider } from "@auth/GoogleAuthProvider";
import { useAuthStore } from '@store/authStore';
import { RelayEnvironmentProvider } from "react-relay";
import environment from "@api/relay/environment";
import { useAppEscapeFallback } from "@/hooks/useEscapeClose";

export default function App() {
  const loadFromStorage = useAuthStore((state) => state.loadFromStorage);
  useAppEscapeFallback();

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  return (
    <RelayEnvironmentProvider environment={environment}>
      <GoogleAuthProvider>
        <ErrorBoundary>
          <AppRouter />
        </ErrorBoundary>
        <Alert />
      </GoogleAuthProvider>
    </RelayEnvironmentProvider>
  );
}
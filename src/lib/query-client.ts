import { focusManager, MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { normalizeApiError } from '@/api/errors';
import { clearAuthToken } from '@/api/auth-token';
import { retryDelay, shouldRetry } from '@/lib/query-retry';
import { useAuthStore } from '@/stores/use-auth-store';
import { useWorkspaceStore } from '@/stores/use-workspace-store';

/**
 * Global error normalization: FORBIDDEN mustChangePassword and 401 route through the auth store so
 * the root layout's redirect guard reacts everywhere, not just on the request that triggered it.
 * Blocked-workspace errors (403 trialExpired/macLimitReached) are left for the calling screen (composer banner, etc.) to read via
 * `normalizeApiError` on its own `error` — this handler only manages the auth-affecting codes.
 */
async function handleGlobalError(error: unknown): Promise<void> {
  const normalized = normalizeApiError(error);

  if (normalized.kind === 'mustChangePassword') {
    useAuthStore.getState().setMustChangePassword(true);
    return;
  }
  if (normalized.kind === 'unauthorized') {
    // Only a 401 received while signed in forces a sign-out. A 401 during bootstrap (`pending`)
    // doesn't mean the stored token is invalid. Keying on status rather than token presence also
    // covers a failed refresh, which clears the token before this handler runs.
    if (useAuthStore.getState().status !== 'signed-in') return;

    clearAuthToken().catch(() => {});
    useAuthStore.getState().setSignedOut();
    useWorkspaceStore.getState().setCurrentWorkspaceId(null);
  }
}

// React Query has no native notion of app focus in React Native; wire it so stale data refetches
// when the app returns to the foreground.
focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener('change', (state) =>
    handleFocus(state === 'active'),
  );
  return () => subscription.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetry,
      retryDelay,
      staleTime: 30_000,
    },
  },
  queryCache: new QueryCache({ onError: handleGlobalError }),
  mutationCache: new MutationCache({ onError: handleGlobalError }),
});

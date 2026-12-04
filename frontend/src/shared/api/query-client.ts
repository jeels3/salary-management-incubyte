import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

const unauthorizedHandlers = new WeakMap<QueryClient, () => void>();

export function isUnauthorizedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status: unknown }).status === 401
  );
}

export function registerUnauthorizedHandler(
  queryClient: QueryClient,
  handler: () => void,
): () => void {
  unauthorizedHandlers.set(queryClient, handler);
  return () => {
    if (unauthorizedHandlers.get(queryClient) === handler) {
      unauthorizedHandlers.delete(queryClient);
    }
  };
}

export function createAppQueryClient(): QueryClient {
  const clientRef: { current?: QueryClient } = {};
  const handleError = (error: unknown) => {
    if (clientRef.current && isUnauthorizedError(error)) {
      unauthorizedHandlers.get(clientRef.current)?.();
    }
  };

  const client = new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

  clientRef.current = client;
  return client;
}

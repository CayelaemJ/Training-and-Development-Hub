declare module '@workspace/replit-auth-web' {
  export type AuthUser = import('@workspace/api-client-react').AuthUser;

  export function useAuth(): {
    user: AuthUser | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    login: () => void;
    logout: () => void;
  };
}

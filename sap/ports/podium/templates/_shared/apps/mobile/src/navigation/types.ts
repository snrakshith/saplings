import type { RouteId } from './routes';

export interface ScreenProps {
  go: (route: RouteId) => void;
}

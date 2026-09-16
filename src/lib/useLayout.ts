import { useWindowDimensions } from 'react-native';

/**
 * Breakpoints shared by every screen so phones, tablets and landscape all get
 * a deliberate layout instead of a stretched phone one.
 */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const shortest = Math.min(width, height);
  const isTablet = shortest >= 600;
  const isLandscape = width > height;
  /** Home feed columns */
  const columns = width >= 1100 ? 3 : width >= 700 ? 2 : 1;
  /** Watch screen: player + details on the left, Up next on the right */
  const splitWatch = width >= 900;
  /** Max width for reading-style lists so they don't stretch edge to edge on tablets */
  const contentMax = 960;
  return { width, height, isTablet, isLandscape, columns, splitWatch, contentMax };
}

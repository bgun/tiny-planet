import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { VISUALS } from '../rules';

/** The canvas renders on demand: keep it redrawing at VISUALS.fps so the living world keeps moving. */
export const useTicker = () => {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const id = window.setInterval(() => invalidate(), 1000 / VISUALS.fps);
    return () => window.clearInterval(id);
  }, [invalidate]);
};

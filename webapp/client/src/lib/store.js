import { create } from 'zustand';

/** React state shared between the DOM sections and the 3D scene. */
export const useApp = create((set) => ({
  // 'credits' -> 'warping' -> 'done'   (open the app with ?intro=0 to skip the crew credits)
  introPhase: new URLSearchParams(window.location.search).get('intro') === '0' ? 'done' : 'credits',
  setIntroPhase: (introPhase) => set({ introPhase }),
  replayIntro: () => set({ introPhase: 'credits' }),

  activeSection: 0,
  setActiveSection: (activeSection) => set({ activeSection }),

  hoveredClass: null,
  setHoveredClass: (hoveredClass) => set({ hoveredClass }),

  // class shown by the morphing specimen galaxy in the Observatory (null = unknown nebula)
  specimenClass: null,
  setSpecimenClass: (specimenClass) => set({ specimenClass }),
}));

/** Per-frame values written by the camera rig and read by the HUD without re-rendering React. */
export const live = {
  s: 0, // continuous section position (0 = hero, 1 = survey, ...)
  warp: 0, // 0..1 speed of travel, drives star streaks and chromatic aberration
  introT: 0, // 0..1 progress of the intro warp jump
  pointer: { x: 0, y: 0 },
  camera: { x: 0, y: 0, z: 0 },
};

export const SECTIONS = [
  { id: 'hero', label: 'Launch', sector: 'HOME-0' },
  { id: 'survey', label: 'The Survey', sector: 'GZ2-SURVEY' },
  { id: 'cnn', label: 'GalaxyCNN', sector: 'GALAXY-I' },
  { id: 'mobilenet', label: 'MobileNetV2', sector: 'GALAXY-II' },
  { id: 'compare', label: 'Compare', sector: 'BINARY-PAIR' },
  { id: 'observatory', label: 'Observatory', sector: 'OBS-DECK' },
];

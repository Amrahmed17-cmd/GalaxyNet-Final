// World layout of the journey. Each section of the page parks the camera at one waypoint.
import * as THREE from 'three';

export const GALAXY_POSITIONS = {
  hero: [0, 0, 0],
  survey: [-46, 8, -80],
  cnn: [-82, -12, -170],
  mobilenet: [64, 16, -250],
  compare: [-8, -6, -350],
  observatory: [38, 10, -440],
};

const v = (a, b = [0, 0, 0]) => new THREE.Vector3(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
const G = GALAXY_POSITIONS;

// cam = where the camera sits, look = where it points. Offsetting `look` sideways puts the galaxy
// on the opposite side of the screen from the section's text panel.
export const WAYPOINTS = [
  { cam: v(G.hero, [0, 9, 16]), look: v(G.hero, [0, 5.6, 0]) },
  { cam: v(G.survey, [0, 1, 30]), look: v(G.survey, [-1, 0, 0]) },
  { cam: v(G.cnn, [-2, 4, 15]), look: v(G.cnn, [-5.5, 0.5, 0]) },
  { cam: v(G.mobilenet, [2, 4, 15]), look: v(G.mobilenet, [5.5, 0.5, 0]) },
  { cam: v(G.compare, [0, 7, 30]), look: v(G.compare, [0, 1, 0]) },
  // specimen sits top-right, in the open sky beside the Observatory heading
  { cam: v(G.observatory, [0, 2, 24]), look: v(G.observatory, [-10.8, -6.1, 0]) },
];

export const INTRO_CAMERA = { cam: v(G.hero, [0, 60, 190]), look: v(G.hero, [0, 0, 0]) };

export const camCurve = new THREE.CatmullRomCurve3(WAYPOINTS.map((w) => w.cam), false, 'centripetal');
export const lookCurve = new THREE.CatmullRomCurve3(WAYPOINTS.map((w) => w.look), false, 'centripetal');

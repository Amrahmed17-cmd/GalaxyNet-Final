// The 8 GalaxyNet classes (Galaxy Zoo 2 morphology labels 0-7, in label order).
// `accent` colours the class's chips and 3D labels in the UI; charts use the validated series palette.
export const CLASSES = [
  {
    id: 0,
    name: 'Round Elliptical',
    short: 'Round',
    code: 'E0 – E2',
    accent: '#ffcf8f',
    blurb: 'A smooth, featureless ball of stars that looks almost circular.',
    detail:
      'Ellipticals are dominated by old, red stars and hold little cold gas, so they form few new stars. No disk, no arms: just light that fades smoothly from a bright core.',
  },
  {
    id: 1,
    name: 'In-between Elliptical',
    short: 'In-between',
    code: 'E3 – E5',
    accent: '#ffb877',
    blurb: 'Smooth like a round elliptical, but visibly stretched.',
    detail:
      'Halfway between a circle and a cigar. It is the most common class in this dataset, and its fuzzy boundaries with Round and Cigar-shaped ellipticals make it a frequent source of confusion.',
  },
  {
    id: 2,
    name: 'Cigar-shaped Elliptical',
    short: 'Cigar',
    code: 'E6 – E7',
    accent: '#ff9f6a',
    blurb: 'A smooth galaxy strongly elongated along one axis.',
    detail:
      'Very flattened smooth galaxies. In a photograph they can look like a disk seen from the side, which is why the models sometimes mix them up with Edge-on galaxies.',
  },
  {
    id: 3,
    name: 'Edge-on',
    short: 'Edge-on',
    code: 'Disk, side view',
    accent: '#8fd0ff',
    blurb: 'A disk galaxy seen exactly from the side: a thin bright streak.',
    detail:
      'Seen side-on, a disk collapses into a sharp line, often split by a dark lane of dust. The spiral pattern is hidden by the viewing angle, so the class is about geometry rather than structure.',
  },
  {
    id: 4,
    name: 'Barred Spiral',
    short: 'Barred',
    code: 'SB',
    accent: '#7fb2ff',
    blurb: 'Spiral arms that start at the ends of a straight bar of stars.',
    detail:
      'A bar of stars crosses the core and the arms wind out from its tips. Bars funnel gas toward the centre. Our own Milky Way is thought to be a barred spiral.',
  },
  {
    id: 5,
    name: 'Unbarred Spiral',
    short: 'Spiral',
    code: 'SA',
    accent: '#86e0ff',
    blurb: 'A disk with spiral arms winding straight out of the central bulge.',
    detail:
      'The classic pinwheel. Arms glow blue with young, hot stars and pink with star-forming nebulae, around an older yellow bulge, with no bar.',
  },
  {
    id: 6,
    name: 'Irregular',
    short: 'Irregular',
    code: 'Irr',
    accent: '#c4a5ff',
    blurb: 'No clear shape: no smooth profile and no regular arms.',
    detail:
      'Clumpy, often gas-rich galaxies with bright knots of star formation. Many were disturbed by a neighbour. They are rare here (3.8%), which makes them hard for the models to learn.',
  },
  {
    id: 7,
    name: 'Merger',
    short: 'Merger',
    code: 'Interacting',
    accent: '#ff8fc8',
    blurb: 'Two or more galaxies in the middle of a collision.',
    detail:
      'Gravity pulls out long tidal tails and bridges of stars as the galaxies fall together. The rarest class in the dataset (1.3% of images) and the hardest one for both models.',
  },
];

export const MODEL_META = {
  cnn: {
    key: 'cnn',
    name: 'GalaxyCNN',
    ordinal: 'Galaxy I',
    color: '#338ced',
    tagline: 'A compact convolutional network, trained from scratch.',
    story:
      'Three convolutional blocks learn galaxy features directly from the pixels: edges and blobs first, then bulges, bars and arms. It has never seen an everyday photograph, only galaxies.',
  },
  mobilenetv2: {
    key: 'mobilenetv2',
    name: 'MobileNetV2',
    ordinal: 'Galaxy II',
    color: '#e76624',
    tagline: 'An ImageNet-pretrained network, fine-tuned for galaxies.',
    story:
      'Transfer learning: a MobileNetV2 backbone that learned from 1.2 million everyday photos gets a new 8-class head (stage 1), then its last four blocks are unfrozen and fine-tuned on galaxies (stage 2).',
  },
};

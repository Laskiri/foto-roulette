import { defaultTheme } from '../theme';

const { canvasEnd, accent, highlight } = defaultTheme.colors;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">
<rect width="1600" height="1200" fill="${canvasEnd}"/>
<circle cx="1150" cy="360" r="170" fill="${highlight}"/>
<path d="M0 1200 L520 520 L880 960 L1120 700 L1600 1200 Z" fill="${accent}"/>
</svg>`;

/** A stand-in for every round photo. */
export const MOCK_PHOTO_URL = `data:image/svg+xml,${encodeURIComponent(svg)}`;

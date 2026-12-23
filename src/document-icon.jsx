import React from 'react';

const glyph = {
  share: 'M10 13a5 5 0 0 0 7.5.5l4-4a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-4 4a5 5 0 0 0 7 7L12 19',
  back: 'M19 12H5m6-6-6 6 6 6',
  right: 'M5 12h14m-6-6 6 6-6 6',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  fold: 'M3 5h4c4 0 3 7 8 7h6m-5-5 5 5-5 5M3 19h4c4 0 3-7 8-7',
  unfold: 'M3 12h5c4 0 4-7 8-7h4M16 1l4 4-4 4M8 12c4 0 4 7 8 7h4m-4-4 4 4-4 4',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1m-1 6h1',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  close: 'M5 5l14 14m0-14L5 19',
  message: 'M5 4h14q2 0 2 2v9q0 2-2 2H9l-5 4v-4q-1 0-1-2V6q0-2 2-2M8 9h8m-8 4h4',
  external: 'M14 4h6v6m0-6L9 15M10 5H5v14h14v-5',
};

export function Icon({ name }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyph[name]} />
    </svg>
  );
}

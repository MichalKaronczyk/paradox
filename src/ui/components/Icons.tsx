/** Drobne ikony interfejsu — rysowane w SVG, zeby nie zalezec od fontu. */

import React from 'react';

const box = { viewBox: '0 0 16 16', 'aria-hidden': true } as const;

export function IconPlay(): React.JSX.Element {
  return (
    <svg {...box}>
      <path d="M4 2.5 13 8l-9 5.5z" />
    </svg>
  );
}

export function IconPause(): React.JSX.Element {
  return (
    <svg {...box}>
      <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />
    </svg>
  );
}

export function IconStep(): React.JSX.Element {
  return (
    <svg {...box}>
      <path d="M3 2.5 11 8l-8 5.5zM12 2.5h2v11h-2z" />
    </svg>
  );
}

export function IconBack(): React.JSX.Element {
  return (
    <svg {...box}>
      <path d="M13 2.5 5 8l8 5.5zM2 2.5h2v11H2z" />
    </svg>
  );
}

export function IconChevron(): React.JSX.Element {
  return (
    <svg {...box}>
      <path d="M5.5 2.5 11 8l-5.5 5.5-1.2-1.2L8.6 8 4.3 3.7z" />
    </svg>
  );
}

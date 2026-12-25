import type { SVGProps } from 'react';

/** One set, drawn for this app: 24 grid, 2px round stroke. */
const paths = {
  arrowLeft: 'M19 12H5m6-6-6 6 6 6',
  arrowRight: 'M5 12h14m-6-6 6 6-6 6',
  bell: 'M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Zm4 10.500a2.200 2.200 0 0 0 4 0',
  bottle: 'M7 3h10v4H7zM8 7v2.200C6.700 10 6 11.200 6 12.700V19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6.300c0-1.500-.700-2.700-2-3.500V7M6 13h12M6 17.500h12',
  calendar: 'M4 6h16v14H4zM4 10.500h16M8.500 3.500V8m7-4.500V8',
  camera: 'M4 7.500h3.500L9 5h6l1.500 2.500H20V19H4zm8 9a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z',
  card: 'M3.500 6h17v12.500h-17zM3.500 10h17M7 15h4',
  check: 'm4.500 13 5 5L19.500 6.500',
  clock: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17ZM12 7.500V12l3 2',
  close: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  help: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17ZM9.600 9.500a2.500 2.500 0 1 1 3.600 2.200c-.800.400-1.200 1-1.200 1.900m0 2.700v.100',
  keyboard: 'M3 6.500h18v11H3zM7 10.200v.100m3.300-.100v.100m3.400-.100v.100m3.300-.100v.100M8 14h8',
  mic: 'M12 14.500a3 3 0 0 0 3-3v-5a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm-6.500-3.500a6.500 6.500 0 0 0 13 0M12 17.500V21',
  minus: 'M5 12h14',
  paper:'M6 3.500h8.500L19 8v12.500H6zM14.500 3.500V8H19M9 12h7M9 16h5',
  pencil: 'm5 19 .900-3.900L16.300 4.700l3 3L8.900 18.100zM14 7l3 3',
  person: 'M12 11.500a3.800 3.800 0 1 0 0-7.600 3.800 3.800 0 0 0 0 7.600ZM4.500 20.500c.700-3.700 3.600-5.800 7.500-5.800s6.800 2.100 7.500 5.800',
  phone: 'M7.500 3h9v18h-9zM11 17.800h2',
  phoneCall: 'M5 4.500h4l1.600 4.200-2.200 1.600a12 12 0 0 0 5.300 5.300l1.600-2.200 4.200 1.600v4c0 .600-.500 1-1 1C11 20 4 13 4 5.500c0-.500.400-1 1-1Z',
  pause: 'M9 5.500v13m6-13v13',
  picture: 'M3.500 5h17v14h-17zM3.500 16.500l4.700-4.700 4.300 4.300 2.500-2.500 5.500 5.400M15.800 9.200v.100',
  pill: 'M10.200 20a4.700 4.700 0 0 1-6.600-6.600l7.200-7.200a4.700 4.700 0 0 1 6.600 6.600zM7.200 9.800l6.600 6.600',
  play: 'M8 5.500v13L18.500 12z',
  plus: 'M12 5v14M5 12h14',
  repeat: 'M4.500 12a7.500 7.500 0 0 1 13-5.100L20 9.500M20 4.500v5h-5M19.500 12a7.500 7.500 0 0 1-13 5.100L4 14.500m0 5v-5h5',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  soundOff: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5m0-5-5 5',
  stop: 'M8.500 3.500h7l5 5v7l-5 5h-7l-5-5v-7zM8 12h8',
  trash: 'M4.500 7h15M9.500 7V4h5v3M6.500 7l.800 13h9.400l.800-13M10.500 11v5m3-5v5',
  warning: 'M12 4 2.800 19.500h18.400zM12 10v4.500m0 2.500v.100',
  zoom: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.300 15.300 20.500 20.500M8 10.500h5m-2.500-2.500v5',
} as const;

export type IconName = keyof typeof paths;

/** Decoration beside words. Give the control its own label. */
export function Icon({ name, size = 24, ...rest }: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: 'none' }}
      {...rest}
    >
      <path d={paths[name]} />
    </svg>
  );
}

export const FLIGHT_WIDTH = 1144;
export const FLIGHT_HEIGHT = 640;
export const FLIGHT_FIELD = { x: 226, y: 14, size: 568 };

export interface FlightLayout {
  width: number;
  height: number;
  field: { x: number; y: number; width: number; height: number };
}

/** Extra room expands the flight field while instrument columns keep their proportions. */
export function getFlightLayout(width = FLIGHT_WIDTH, height = FLIGHT_HEIGHT): FlightLayout {
  const fittedWidth = Number.isFinite(width) ? Math.max(FLIGHT_WIDTH, Math.round(width)) : FLIGHT_WIDTH;
  const fittedHeight = Number.isFinite(height) ? Math.max(FLIGHT_HEIGHT, Math.round(height)) : FLIGHT_HEIGHT;
  return {
    width: fittedWidth,
    height: fittedHeight,
    field: {
      x: FLIGHT_FIELD.x, y: FLIGHT_FIELD.y,
      width: FLIGHT_FIELD.size + fittedWidth - FLIGHT_WIDTH,
      height: fittedHeight - FLIGHT_FIELD.y - 14,
    },
  };
}

/** Bounds in the original 700 × 700 flight coordinate space. */
export interface FlightObstacle {
  x: number;
  y: number;
  width: number;
  height: number;
  symbol: string;
  angle: number;
}

export interface FlightFrame {
  x: number;
  y: number;
  hull: number;
  maxHull: number;
  altitude: number;
  thrusters: number;
  elapsed: number;
  motion: boolean;
  damage: number;
  bank: number;
  obstacles: readonly FlightObstacle[];
}

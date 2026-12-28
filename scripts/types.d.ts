declare module 'polygon-clipping' {
  export type Pair = [number, number];
  export type Ring = Pair[];
  export type Polygon = Ring[];
  export type MultiPolygon = Polygon[];
  export type Geom = Polygon | MultiPolygon;
  const polygonClipping: {
    union(...geoms: Geom[]): MultiPolygon;
    intersection(subject: Geom, ...clips: Geom[]): MultiPolygon;
    difference(subject: Geom, ...clips: Geom[]): MultiPolygon;
  };
  export default polygonClipping;
}

declare module 'topojson-server' {
  export function topology(objects: Record<string, unknown>, quantization?: number): Record<string, unknown>;
}

declare module 'topojson-simplify' {
  export function presimplify(topology: Record<string, unknown>): Record<string, unknown>;
  export function simplify(topology: Record<string, unknown>, minWeight: number): Record<string, unknown>;
  export function quantile(topology: Record<string, unknown>, p: number): number;
}

declare module 'd3-delaunay' {
  export class Delaunay<T> {
    static from(points: ArrayLike<ArrayLike<number>>): Delaunay<number[]>;
    voronoi(bounds?: [number, number, number, number]): {
      cellPolygon(i: number): Array<[number, number]> | null;
    };
  }
}

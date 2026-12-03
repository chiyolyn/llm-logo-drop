declare module 'poly-decomp' {
  const decomp: {
    decomp(polygon: [number, number][]): [number, number][][];
    quickDecomp(polygon: [number, number][]): [number, number][][];
    isSimple(polygon: [number, number][]): boolean;
    makeCCW(polygon: [number, number][]): boolean;
    removeCollinearPoints(polygon: [number, number][], thresholdAngle: number): void;
    removeDuplicatePoints(polygon: [number, number][], precision: number): void;
  };
  export default decomp;
}

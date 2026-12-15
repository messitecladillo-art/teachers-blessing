export type Template = 'log' | 'cubic' | 'sine';
export type Point = [number, number];
export const fmt = (n: number) => (Math.abs(n) < .005 ? 0 : n).toFixed(2);

export function graph(kind: Template, a: number, w: number, phi: number) {
  if (kind === 'log') {
    const peak = a > 0 ? 1 / a : 0;
    return {
      f: (x: number) => Math.log(x) - a*x,
      d: (x: number) => 1/x - a,
      points: (peak ? [[peak, -Math.log(a)-1]] : []) as Point[],
      xmin: -Math.max(.6, peak*.16), xmax: Math.max(5, peak*1.4), ymin: -5, ymax: Math.max(4, 2-5*a, Math.log(peak)+.5),
    };
  }
  if (kind === 'cubic') {
    const r = Math.sqrt(Math.max(0,a));
    const k = 2*a*r;
    return {
      f: (x: number) => x*x*x - 3*a*x + 1,
      d: (x: number) => 3*(x*x-a),
      points: (a > 0 ? [[-r,1+k],[r,1-k]] : []) as Point[],
      xmin: -3.5, xmax: 3.5, ymin: -10, ymax: 12,
    };
  }
  const points: Point[] = [];
  for (let i=-8; i<=8; i++) {
    const x = (Math.PI/2 + i*Math.PI - phi)/w;
    if (Math.abs(x) <= 2*Math.PI) points.push([x,i%2 ? -a : a]);
  }
  return {
    f: (x: number) => a*Math.sin(w*x+phi),
    d: (x: number) => a*w*Math.cos(w*x+phi),
    points, xmin: -2*Math.PI, xmax: 2*Math.PI, ymin: -3.5, ymax: 3.5,
  };
}
export type Graph = ReturnType<typeof graph>;

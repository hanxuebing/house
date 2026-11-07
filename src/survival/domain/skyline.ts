// Conservative silhouette of the panorama, in the wide camera's screen space.
// Stars stay in open sky; an aircraft fades behind the ruined right-hand roof.
const skyline = [[0,405],[190,382],[280,380],[338,305],[390,190],[429,313],[530,345],[635,337],[700,270],[750,195],[855,183],[938,123],[1007,58],[1026,8],[1067,73],[1146,11],[1196,13],[1228,143],[1330,229],[1410,270],[1506,341]] as const;
export function skyCeiling(x: number): number {
  for (let i=1;i<skyline.length;i++) {
    const a=skyline[i-1]!,b=skyline[i]!;
    if (x<=b[0]) return a[1]+(b[1]-a[1])*Math.max(0,(x-a[0])/(b[0]-a[0]));
  }
  return skyline[skyline.length-1]![1];
}

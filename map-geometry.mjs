// The seam runs through the Bering Strait rather than through the Americas.
export const WORLD_CENTER_LONGITUDE=11;
export function worldProjection(extent){
 return d3.geoNaturalEarth1().rotate([-WORLD_CENTER_LONGITUDE,0]).fitExtent(extent,{type:'Sphere'});
}
export function flightPath(projection,origin,destination){
 // OD diagram links use projected endpoints. They represent connectivity, not
 // physical flight tracks. A shallow continuous curve avoids seam fragments
 // and the dense polar arch produced by great-circle paths on a world map.
 const a=projection(origin),b=projection(destination);
 const distance=Math.hypot(b[0]-a[0],b[1]-a[1]);
 const bend=Math.min(distance*.12,projection.scale()*.18);
 return 'M'+a[0]+','+a[1]+'Q'+((a[0]+b[0])/2)+','+((a[1]+b[1])/2-bend)+' '+b[0]+','+b[1];
}

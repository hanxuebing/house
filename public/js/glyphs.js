// Row zero is the top of a glyph; bit zero is its top-left pixel.
// Three 12-bit chunks stay exact even in GLSL ES 1.00 float arithmetic.
export const CELL_COLUMNS=6,CELL_ROWS=8;
export const DEFAULT_CELL_WIDTH=8,MIN_CELL_WIDTH=4,MAX_CELL_WIDTH=16;
export const DEFAULT_CELL_HEIGHT=10,MIN_CELL_HEIGHT=6,MAX_CELL_HEIGHT=20;
export const GLYPHS=[
 ['space',['00000','00000','00000','00000','00000','00000','00000']],
 ['.',['00000','00000','00000','00000','00000','00100','00000']],
 [':',['00000','00100','00000','00000','00100','00000','00000']],
 ['-',['00000','00000','00000','11111','00000','00000','00000']],
 ['+',['00000','00100','00100','11111','00100','00100','00000']],
 ['=',['00000','00000','11111','00000','11111','00000','00000']],
 ['*',['00000','10101','01110','11111','01110','10101','00000']],
 ['x',['00000','10001','01010','00100','01010','10001','00000']],
 ['o',['00000','01110','10001','10001','10001','01110','00000']],
 ['%',['11001','11010','00010','00100','01000','01011','10011']],
 ['#',['01010','01010','11111','01010','11111','01010','01010']],
 ['M',['10001','11011','10101','10101','10001','10001','10001']],
 ['W',['10001','10001','10001','10101','10101','11011','10001']],
 ['8',['01110','10001','10001','01110','10001','10001','01110']],
 ['@',['01110','10001','10111','10101','10111','10000','01111']],
 ['B',['11110','10001','10001','11110','10001','10001','11110']]
];
export const glyphCoverage=rows=>rows.join('').replace(/0/g,'').length;
export const GLYPH_RAMP=[...GLYPHS].sort((a,b)=>glyphCoverage(a[1])-glyphCoverage(b[1]));
export function packGlyph(rows){
 if(rows.length!==7||rows.some(row=>!/^[01]{5}$/.test(row)))throw new RangeError('Glyphs must be seven rows of five binary pixels.');
 const parts=[0,0,0];
 for(const[index,bit]of [...rows.join('')].entries())if(bit==='1')parts[Math.floor(index/12)]+=2**(index%12);
 return parts;
}
export function glyphGLSL(){
 const encoded=GLYPH_RAMP.map(([,rows])=>'vec3('+packGlyph(rows).map(n=>n+'.0').join(',')+')');
 return encoded.slice(0,-1).map((bits,index)=>`if(index<${index+.5})return ${bits};`).join('\n')+'\nreturn '+encoded.at(-1)+';';
}
export function clampCellHeight(height){return Number.isFinite(height)?Math.max(MIN_CELL_HEIGHT,Math.min(MAX_CELL_HEIGHT,height)):DEFAULT_CELL_HEIGHT;}
export function clampCellWidth(width){return Number.isFinite(width)?Math.max(MIN_CELL_WIDTH,Math.min(MAX_CELL_WIDTH,width)):DEFAULT_CELL_WIDTH;}
// Logical camera dimensions, independent of CSS size or render-target pixel ratio.
// The quarter-cell taps form a bounded, symmetric stencil around each center.
export function asciiSamplingLayout(width,height,cellWidth=DEFAULT_CELL_WIDTH,cellHeight=DEFAULT_CELL_HEIGHT){
 const resolution=[width,height].map(value=>Number.isFinite(value)&&value>0?value:1);
 const cell=[clampCellWidth(cellWidth),clampCellHeight(cellHeight)];
 return {resolution,cell,sampleOffset:cell.map((size,index)=>size*.25/resolution[index])};
}

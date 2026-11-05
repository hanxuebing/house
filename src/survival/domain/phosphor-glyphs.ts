import type { Glyph, GlyphRows, SamplingLayout } from './types';
// Actual 5 x 7 ASCII bitmaps, read from the top left. Each character reserves
// one extra column/row of cell space so bright shapes remain separate letters.
export const CELL_COLUMNS=6,CELL_ROWS=8;
export const DEFAULT_CELL_WIDTH=6,DEFAULT_CELL_HEIGHT=8;
export const MIN_CELL_WIDTH=6,MAX_CELL_WIDTH=18,MIN_CELL_HEIGHT=8,MAX_CELL_HEIGHT=24;
export const LUMA_FLOOR=.018,DENSITY_EXPONENT=.35,MAX_INK_BOOST=3;
export const GLYPHS: Glyph[]=[
 [' ',['00000','00000','00000','00000','00000','00000','00000']],
 ['.', ['00000','00000','00000','00000','00000','00100','00000']],
 [':', ['00000','00100','00000','00000','00100','00000','00000']],
 ['-', ['00000','00000','00000','11111','00000','00000','00000']],
 ['+', ['00000','00100','00100','11111','00100','00100','00000']],
 ['=', ['00000','00000','11111','00000','11111','00000','00000']],
 ['1', ['00100','01100','00100','00100','00100','00100','01110']],
 ['X', ['10001','10001','01010','00100','01010','10001','10001']],
 ['S', ['01111','10000','10000','01110','00001','00001','11110']],
 ['0', ['01110','10001','10001','10001','10001','10001','01110']],
 ['O', ['01110','10001','10001','10001','10001','10001','01110']],
 ['3', ['11110','00001','00001','01110','00001','00001','11110']],
 ['8', ['01110','10001','10001','01110','10001','10001','01110']],
 ['#', ['01010','01010','11111','01010','11111','01010','01010']],
 ['H', ['10001','10001','10001','11111','10001','10001','10001']],
 ['M', ['10001','11011','10101','10101','10001','10001','10001']],
 ['W', ['10001','10001','10001','10101','10101','11011','10001']],
 ['B', ['11110','10001','10001','11110','10001','10001','11110']],
 ['@', ['01110','10001','10111','10101','10111','10000','01111']]
];
export const glyphCoverage=(rows: GlyphRows): number=>rows.join('').replace(/0/g,'').length;
// Shape-bearing signals use a compact alphabet. Horizontal -/= glyphs made
// scanned walls collapse into stripes, while the larger atlas remains usable
// for packing/reference checks and future explicit labels.
export const SIGNAL_ALPHABET=' .:+XS08@';
export const GLYPH_RAMP=GLYPHS.filter(([name])=>SIGNAL_ALPHABET.includes(name)).sort((a,b)=>glyphCoverage(a[1])-glyphCoverage(b[1]));
export function packGlyph(rows: GlyphRows): number[]{
 if(rows.length!==7||rows.some(row=>!/^[01]{5}$/.test(row)))throw new RangeError('Expected seven five-bit rows.');
 const chunks=[0,0,0];
 for(const[index,bit]of [...rows.join('')].entries())if(bit==='1')chunks[Math.floor(index/12)]+=2**(index%12);
 return chunks;
}
export function glyphGLSL(): string{
 const encoded=GLYPH_RAMP.map(([,rows])=>'vec3('+packGlyph(rows).map(value=>value+'.0').join(',')+')');
 return encoded.slice(0,-1).map((value,index)=>`if(index<${index+.5})return ${value};`).join('\n')+'\nreturn '+encoded.at(-1)+';';
}
export function glyphDensityIndex(luminance: number): number{
 const light=Number.isFinite(luminance)?Math.max(0,Math.min(1,luminance)):0;
 const density=Math.pow(Math.max(0,(light-LUMA_FLOOR)/(1-LUMA_FLOOR)),DENSITY_EXPONENT);
 return Math.min(GLYPH_RAMP.length-1,Math.floor(density*GLYPH_RAMP.length));
}
// A narrow bright scan can occupy only one of the existing five samples. Its
// geometric signal retains that evidence without turning a uniform dark halo
// into a strong shape. The same scalar boosts RGB, so source hue is preserved.
export function phosphorSignal(averageLuminance: number,peakLuminance: number): {luminance:number;inkBoost:number}{
 const average=Number.isFinite(averageLuminance)?Math.max(0,Math.min(1,averageLuminance)):0;
 const peak=Number.isFinite(peakLuminance)?Math.max(average,Math.min(1,peakLuminance)):average;
 const luminance=Math.sqrt(average*peak);
 return {luminance,inkBoost:Math.min(MAX_INK_BOOST,Math.max(1,luminance/Math.max(average,.001)))};
}
export function clampCellWidth(value: number): number{return Number.isFinite(value)?Math.max(MIN_CELL_WIDTH,Math.min(MAX_CELL_WIDTH,value)):DEFAULT_CELL_WIDTH;}
export function clampCellHeight(value: number): number{return Number.isFinite(value)?Math.max(MIN_CELL_HEIGHT,Math.min(MAX_CELL_HEIGHT,value)):DEFAULT_CELL_HEIGHT;}
// Camera units, independent of CSS dimensions, DPR or FBO physical resolution.
export function phosphorSamplingLayout(width: number,height: number,cellWidth=DEFAULT_CELL_WIDTH,cellHeight=DEFAULT_CELL_HEIGHT): SamplingLayout{
 const resolution=[width,height].map(value=>Number.isFinite(value)&&value>0?value:1);
 const cell=[clampCellWidth(cellWidth),clampCellHeight(cellHeight)];
 return {resolution,cell,sampleOffset:cell.map((size,index)=>size*.25/resolution[index])};
}
// A logical 6 x 8 cell must not shrink to 2.6 x 3.5 CSS pixels in a narrow
// window. Grow only the sampling cell; world/camera coordinates stay intact.
export function phosphorDisplayLayout(width: number,height: number,cellWidth=DEFAULT_CELL_WIDTH,cellHeight=DEFAULT_CELL_HEIGHT,displayWidth?: number,displayHeight?: number): SamplingLayout{
 const base=phosphorSamplingLayout(width,height,cellWidth,cellHeight);
 const displayed=[displayWidth,displayHeight];
 const scale=displayed.map((value,index)=>typeof value==='number'&&Number.isFinite(value)&&value>0?Math.min(1,value/base.resolution[index]):null);
 // FIT preserves aspect ratio, so one available axis can stand in for the
 // other. Missing/zero display metrics retain the ordinary logical layout.
 scale[0]??=scale[1]??1;scale[1]??=scale[0];
 const cell=base.cell.map((size,index)=>Math.min(Math.max(size,base.resolution[index]),Math.ceil(size/(scale[index]??1))));
 return {resolution:base.resolution,cell,sampleOffset:cell.map((size,index)=>size*.25/base.resolution[index])};
}

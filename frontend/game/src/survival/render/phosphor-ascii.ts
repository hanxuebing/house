import Phaser from 'phaser';
import{glyphGLSL,GLYPH_RAMP,phosphorDisplayLayout,DEFAULT_CELL_WIDTH,DEFAULT_CELL_HEIGHT,LUMA_FLOOR,DENSITY_EXPONENT,MAX_INK_BOOST}from'../domain/phosphor-glyphs';

export const PHOSPHOR_DEFAULTS=Object.freeze({cellWidth:DEFAULT_CELL_WIDTH,cellHeight:DEFAULT_CELL_HEIGHT,colorMode:1,backgroundDarkness:.045,signalGain:1.18});
const NODE_NAME='SurvivalPhosphorAsciiV1';
const finiteClamp=(value: number,min: number,max: number,fallback: number): number=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;

export function phosphorDisplaySize(canvas?: Pick<HTMLCanvasElement,'getBoundingClientRect'>,scaleManager?: {displaySize?: {width: number;height: number}}): {width?: number;height?: number}{
 const rect=canvas?.getBoundingClientRect?.(),fallback=scaleManager?.displaySize;
 const metric=(primary: number | undefined,secondary: number | undefined): number | undefined=>typeof primary==='number'&&Number.isFinite(primary)&&primary>0?primary:typeof secondary==='number'&&Number.isFinite(secondary)&&secondary>0?secondary:undefined;
 return {width:metric(rect?.width,fallback?.width),height:metric(rect?.height,fallback?.height)};
}

// One source-to-character pass. Five bounded taps determine the cell color and
// peak signal; a sixth tap is used only by the optional local-ink color mode.
// No original-image foreground overlay, palette wash, second character pass,
// or previous-frame texture is involved.
export const PHOSPHOR_FRAGMENT=`
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 resolution;
uniform vec2 cellSize;
uniform vec2 sampleOffset;
uniform float enabled;
uniform float colorMode;
uniform float backgroundDarkness;
uniform float signalGain;
varying vec2 outTexCoord;
vec3 glyph(float index){${glyphGLSL()}}
float ink(vec3 bits,vec2 local){
 vec2 q=floor(local*vec2(6.0,8.0));
 if(q.x<0.0||q.x>=5.0||q.y<0.0||q.y>=7.0)return 0.0;
 float index=q.y*5.0+q.x;
 float chunk=index<12.0?bits.x:(index<24.0?bits.y:bits.z);
 return mod(floor(chunk/pow(2.0,mod(index,12.0))),2.0);
}
vec3 sourceColor(vec2 uv){return texture2D(uMainSampler,clamp(uv,0.0,1.0)).rgb;}
void main(){
 if(enabled<.5){gl_FragColor=texture2D(uMainSampler,outTexCoord);return;}
 // Phaser's filter UVs are bottom-up; the grid and font read top-down.
 vec2 screen=vec2(outTexCoord.x,1.0-outTexCoord.y)*resolution;
 vec2 cellIndex=floor(screen/cellSize);
 vec2 cellStart=cellIndex*cellSize;
 vec2 visibleEnd=min(cellStart+cellSize,resolution);
 vec2 center=(cellStart+visibleEnd)*.5;
 vec2 uv=vec2(center.x/resolution.x,1.0-center.y/resolution.y);
 vec2 offset=min(sampleOffset,(visibleEnd-cellStart)*.25/resolution);
 vec3 sample0=sourceColor(uv);
 vec3 sample1=sourceColor(uv+offset);
 vec3 sample2=sourceColor(uv-offset);
 vec3 sample3=sourceColor(uv+vec2(offset.x,-offset.y));
 vec3 sample4=sourceColor(uv+vec2(-offset.x,offset.y));
 vec3 average=sample0*.4+(sample1+sample2+sample3+sample4)*.15;
 vec3 lumaWeights=vec3(.2126,.7152,.0722);
 float averageLuminance=clamp(dot(average,lumaWeights),0.0,1.0);
 float peakLuminance=max(max(dot(sample0,lumaWeights),dot(sample1,lumaWeights)),max(dot(sample2,lumaWeights),max(dot(sample3,lumaWeights),dot(sample4,lumaWeights))));
 float luminance=sqrt(averageLuminance*max(averageLuminance,peakLuminance));
 float density=pow(max(0.0,(luminance-${LUMA_FLOOR})/${1-LUMA_FLOOR}),${DENSITY_EXPONENT});
 float index=min(floor(density*${GLYPH_RAMP.length}.0),${GLYPH_RAMP.length-1}.0);
 float mark=ink(glyph(index),fract(screen/cellSize));
 vec3 foreground=average;
 // Mode 1 is a uniform original-source color per letter. Mode 0 retains
 // source detail inside its strokes only; the gaps never reveal a pixel image.
 if(colorMode<.5)foreground=sourceColor(outTexCoord);
 float inkBoost=clamp(luminance/max(averageLuminance,.001),1.0,${MAX_INK_BOOST}.0);
 foreground=clamp(foreground*(signalGain*inkBoost),0.0,1.0);
 // A near-black blue phosphor floor leaves generous negative space. It does
 // not recolor the glyph; source RGB alone colors every visible stroke.
 vec3 background=vec3(.0015,.0035,.008)+average*backgroundDarkness;
 gl_FragColor=vec4(mix(background,foreground,mark),1.0);
}`;

export class PhosphorController extends Phaser.Filters.Controller {
 enabled=1;
 cellWidth: number=PHOSPHOR_DEFAULTS.cellWidth;
 cellHeight: number=PHOSPHOR_DEFAULTS.cellHeight;
 colorMode: number=PHOSPHOR_DEFAULTS.colorMode;
 backgroundDarkness: number=PHOSPHOR_DEFAULTS.backgroundDarkness;
 signalGain: number=PHOSPHOR_DEFAULTS.signalGain;
 phosphorCanvas?: HTMLCanvasElement;
 phosphorScale?: Phaser.Scale.ScaleManager;
}
function nodeType(){
 return class PhosphorAsciiNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader{
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager){super(NODE_NAME,manager,undefined,PHOSPHOR_FRAGMENT);}
  setupUniforms(controller: PhosphorController,context: Phaser.Renderer.WebGL.DrawingContext): void{
   const camera=controller.camera,defaults=PHOSPHOR_DEFAULTS;
   const displayed=phosphorDisplaySize(controller.phosphorCanvas,controller.phosphorScale);
   const layout=phosphorDisplayLayout(camera?.width??context.width,camera?.height??context.height,controller.cellWidth,controller.cellHeight,displayed.width,displayed.height);
   const uniforms=this.programManager;
   uniforms.setUniform('resolution',layout.resolution);
   uniforms.setUniform('cellSize',layout.cell);
   uniforms.setUniform('sampleOffset',layout.sampleOffset);
   uniforms.setUniform('enabled',controller.enabled?1:0);
   uniforms.setUniform('colorMode',Math.round(finiteClamp(controller.colorMode,0,1,defaults.colorMode)));
   uniforms.setUniform('backgroundDarkness',finiteClamp(controller.backgroundDarkness,0,.18,defaults.backgroundDarkness));
   uniforms.setUniform('signalGain',finiteClamp(controller.signalGain,.65,2.2,defaults.signalGain));
  }
 };
}

export function installPhosphorAscii(scene: Phaser.Scene): {ascii: PhosphorController} | null{
 const renderer=scene.game.renderer;if(!('gl' in renderer)||!renderer.gl)return null;
 const nodes=renderer.renderNodes;
 if(!nodes.hasNode(NODE_NAME))nodes.addNodeConstructor(NODE_NAME,nodeType());
 const camera=scene.cameras.main,ascii=new PhosphorController(camera,NODE_NAME);
 Object.assign(ascii,{enabled:1,...PHOSPHOR_DEFAULTS,phosphorCanvas:scene.game.canvas,phosphorScale:scene.scale||scene.game.scale});
 camera.filters.internal.add(ascii);
 return{ascii};
}

import {glyphGLSL,GLYPH_RAMP,asciiSamplingLayout,DEFAULT_CELL_WIDTH,DEFAULT_CELL_HEIGHT} from './glyphs.js';
const P=globalThis.Phaser;
// Six source reads, one pass: five for cell color/density, one for ink detail.
// Ink retains source RGB; gaps reveal a dim, detailed pixel backdrop.
export const ASCII_FRAGMENT=`
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 resolution;
uniform vec2 cellSize;
uniform vec2 sampleOffset;
uniform float enabled;
uniform float colorMode;
uniform float backgroundDarkness;
uniform float foregroundClarity;
varying vec2 outTexCoord;
vec3 glyph(float index){${glyphGLSL()}}
float ink(vec3 bits,vec2 local){
 vec2 q=floor(local*vec2(6.0,8.0));
 if(q.x<0.0||q.x>=5.0||q.y<0.0||q.y>=7.0)return 0.0;
 float i=q.y*5.0+q.x;
 float chunk=i<12.0?bits.x:(i<24.0?bits.y:bits.z);
 return mod(floor(chunk/pow(2.0,mod(i,12.0))),2.0);
}
vec3 sourceColor(vec2 uv){return texture2D(uMainSampler,clamp(uv,0.0,1.0)).rgb;}
void main(){
 if(enabled<.5){gl_FragColor=texture2D(uMainSampler,outTexCoord);return;}
 // FBO UVs run bottom-up. Both grid placement and glyph rows use top-left space.
 vec2 screen=vec2(outTexCoord.x,1.0-outTexCoord.y)*resolution;
 vec2 cellIndex=floor(screen/cellSize);
 vec2 center=(cellIndex+.5)*cellSize;
 // A clipped cell at the right/bottom edge samples its visible portion only.
 vec2 visibleEnd=min((cellIndex+1.0)*cellSize,resolution);
 center=(cellIndex*cellSize+visibleEnd)*.5;
 vec2 uv=vec2(center.x/resolution.x,1.0-center.y/resolution.y);
 vec2 offset=min(sampleOffset,(visibleEnd-cellIndex*cellSize)*.25/resolution);
 vec3 avgColor=sourceColor(uv)*.4;
 avgColor+=sourceColor(uv+offset)*.15;
 avgColor+=sourceColor(uv-offset)*.15;
 avgColor+=sourceColor(uv+vec2(offset.x,-offset.y))*.15;
 avgColor+=sourceColor(uv+vec2(-offset.x,offset.y))*.15;
 float luminance=clamp(dot(avgColor,vec3(.2126,.7152,.0722)),0.0,1.0);
 // Perceptual density preserves dark shapes; it never multiplies source RGB.
 float index=min(floor(sqrt(luminance)*${GLYPH_RAMP.length}.0),${GLYPH_RAMP.length-1}.0);
 float mark=ink(glyph(index),fract(screen/cellSize));
 vec3 detailColor=sourceColor(outTexCoord);
 vec3 bgColor=mix(avgColor,detailColor,.75)*clamp(backgroundDarkness,0.0,.85);
 vec3 foreground=colorMode<.5?detailColor:avgColor;
 vec3 finalColor=mix(bgColor,foreground,mark);
 // Reuse the existing source sample for readable people and ground objects.
 // The near-field transition is vertical; distant neon retains stronger glyphs.
 float nearField=smoothstep(.50,.72,screen.y/resolution.y);
 float focus=(1.0-step(.5,colorMode))*nearField*clamp(foregroundClarity,0.0,.65);
 finalColor=mix(finalColor,detailColor,focus);
 gl_FragColor=vec4(finalColor,1.0);
}`;
class AsciiNode extends P.Renderer.WebGL.RenderNodes.BaseFilterShader{
 constructor(manager){super('EmberSourceAscii',manager,null,ASCII_FRAGMENT);}
 setupUniforms(controller,context){
  const camera=controller.camera;
  const layout=asciiSamplingLayout(camera?.width??context.width,camera?.height??context.height,controller.cellWidth,controller.cellHeight);
  const uniforms=this.programManager;
  uniforms.setUniform('resolution',layout.resolution);
  uniforms.setUniform('cellSize',layout.cell);
  uniforms.setUniform('sampleOffset',layout.sampleOffset);
  uniforms.setUniform('enabled',controller.enabled?1:0);
  const colorMode=Number.isFinite(controller.colorMode)?Math.round(Math.max(0,Math.min(1,controller.colorMode))):0;
  const darkness=Number.isFinite(controller.backgroundDarkness)?Math.max(0,Math.min(.85,controller.backgroundDarkness)):.65;
  const clarity=Number.isFinite(controller.foregroundClarity)?Math.max(0,Math.min(.65,controller.foregroundClarity)):.45;
  uniforms.setUniform('colorMode',colorMode);
  uniforms.setUniform('backgroundDarkness',darkness);
  uniforms.setUniform('foregroundClarity',clarity);
 }
}
export function installAsciiFilter(scene){
 const renderer=scene.game.renderer;if(!renderer.gl)return null;
 const nodes=renderer.renderNodes;
 if(!nodes.hasNode('EmberSourceAscii'))nodes.addNodeConstructor('EmberSourceAscii',AsciiNode);
 const camera=scene.cameras.main,ascii=new P.Filters.Controller(camera,'EmberSourceAscii');
 ascii.enabled=1;ascii.cellWidth=DEFAULT_CELL_WIDTH;ascii.cellHeight=DEFAULT_CELL_HEIGHT;
 ascii.colorMode=0;ascii.backgroundDarkness=.65;ascii.foregroundClarity=.45;
 camera.filters.internal.add(ascii);
 return {ascii};
}

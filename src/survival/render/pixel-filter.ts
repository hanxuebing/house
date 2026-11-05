// One camera pass, 23 texture reads when enabled; one raw read in bypass mode.
// No character conversion, downsampling, history buffer, or temporal persistence.
import Phaser from 'phaser';
export const PIXEL_CRT_FRAGMENT=`
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform float enabled;
uniform vec2 resolution;
uniform float strength;
uniform float time;
uniform float crt;
uniform float softness;
varying vec2 outTexCoord;
vec3 sourceColor(vec2 uv){return texture2D(uMainSampler,clamp(uv,0.0,1.0)).rgb;}
vec3 bright(vec3 c){
 float peak=max(max(c.r,c.g),c.b);
 // The soft knee keeps dark scenery quiet and preserves saturated neon hues.
 return c*(smoothstep(.50,.90,peak)*max(peak-.45,0.0)/max(peak,.0001));
}
float grain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
 if(enabled<.5){gl_FragColor=texture2D(uMainSampler,outTexCoord);return;}
 vec2 d=1.0/resolution;
 vec2 centered=outTexCoord*2.0-1.0;
 // Very mild glass curvature: preserve readable objects and the inner terminal.
 vec2 p=outTexCoord+centered*dot(centered,centered)*.004*crt;
 if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0){gl_FragColor=vec4(.002,.005,.009,1.0);return;}
 vec2 split=vec2((.10+dot(centered,centered)*.12)*crt,0.0)*d;
 vec3 base=vec3(sourceColor(p+split).r,sourceColor(p).g,sourceColor(p-split).b);
 vec3 n=sourceColor(p+vec2(0.,-1.)*d),s=sourceColor(p+vec2(0.,1.)*d);
 vec3 e=sourceColor(p+vec2(1.,0.)*d),w=sourceColor(p+vec2(-1.,0.)*d);
 vec3 phosphor=(n+s+e+w)*.25;
 float edge=abs(dot(phosphor-base,vec3(.2126,.7152,.0722)));
 // At default softness only 2-4% of the immediate neighbours is mixed in.
 // High-contrast silhouettes retain more of the original sharp sprite color.
 float diffusion=softness*.22*(1.0-.55*smoothstep(.08,.40,edge));
 vec3 color=mix(base,phosphor,diffusion);
 vec3 glow=(bright(n)+bright(s)+bright(e)+bright(w))*.12;
 glow+=(bright(sourceColor(p+vec2(3.,0.)*d))+bright(sourceColor(p-vec2(3.,0.)*d)))*.11;
 glow+=(bright(sourceColor(p+vec2(0.,3.)*d))+bright(sourceColor(p-vec2(0.,3.)*d)))*.11;
 glow+=(bright(sourceColor(p+vec2(3.,3.)*d))+bright(sourceColor(p-vec2(3.,3.)*d)))*.07;
 glow+=(bright(sourceColor(p+vec2(3.,-3.)*d))+bright(sourceColor(p-vec2(3.,-3.)*d)))*.07;
 glow+=(bright(sourceColor(p+vec2(8.,0.)*d))+bright(sourceColor(p-vec2(8.,0.)*d)))*.055;
 glow+=(bright(sourceColor(p+vec2(0.,8.)*d))+bright(sourceColor(p-vec2(0.,8.)*d)))*.055;
 glow+=(bright(sourceColor(p+vec2(7.,7.)*d))+bright(sourceColor(p-vec2(7.,7.)*d)))*.035;
 glow+=(bright(sourceColor(p+vec2(7.,-7.)*d))+bright(sourceColor(p-vec2(7.,-7.)*d)))*.035;
 // Screen-style halation fills available headroom instead of clipping cores.
 color+=(vec3(1.0)-clamp(color,0.0,1.0))*clamp(glow*strength*.32,0.0,.32);
 float scan=.976+.024*sin(p.y*resolution.y*3.14159265);
 color*=mix(1.0,scan,crt);
 float band=exp(-pow((outTexCoord.y-fract(time*.055))/.06,2.0));
 color+=color*band*.006*crt;
 color+=(grain(floor(outTexCoord*resolution)+floor(time*6.0))-.5)*.002*crt;
 vec2 v=outTexCoord*(1.0-outTexCoord);
 color*=mix(1.0,.92+.08*pow(max(16.0*v.x*v.y,0.0),.2),crt);
 gl_FragColor=vec4(max(color,vec3(.0015,.004,.006)),1.0);
}`;
export class PixelCrtController extends Phaser.Filters.Controller {
 enabled: number | boolean | undefined=1;
 strength=1.05;
 time=0;
 crt=.45;
 softness=.18;
}
export class PixelCrtNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader{
 constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager){super('EmberPixelCrt',manager,undefined,PIXEL_CRT_FRAGMENT);}
 setupUniforms(controller: PixelCrtController,context: Phaser.Renderer.WebGL.DrawingContext): void{
  const uniforms=this.programManager;
  uniforms.setUniform('enabled',controller.enabled===0||controller.enabled===false?0:1);
  uniforms.setUniform('resolution',[context.width,context.height]);
  uniforms.setUniform('strength',controller.strength);
  uniforms.setUniform('time',controller.time);
  uniforms.setUniform('crt',controller.crt);
  const softness=Number.isFinite(controller.softness)?controller.softness:.18;
  uniforms.setUniform('softness',Math.max(0,Math.min(.6,softness)));
 }
}
export function installPixelFilters(scene: Phaser.Scene): {neon: PixelCrtController} | null{
 const renderer=scene.game.renderer;if(!('gl' in renderer)||!renderer.gl)return null;
 const nodes=renderer.renderNodes;
 if(!nodes.hasNode('EmberPixelCrt'))nodes.addNodeConstructor('EmberPixelCrt',PixelCrtNode);
 const camera=scene.cameras.main;
 const neon=new PixelCrtController(camera,'EmberPixelCrt');
 neon.enabled=1;neon.strength=1.05;neon.time=0;neon.crt=.45;neon.softness=.18;
 camera.filters.internal.add(neon);
 return {neon};
}

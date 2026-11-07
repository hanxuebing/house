import Phaser from 'phaser';
import {fireField,radialFireFalloff,RADIAL_FIRE_FRAME} from '../domain/radial-fire';

const NODE_NAME='District17RadialFire';
export const RADIAL_FIRE_FRAGMENT=`
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform float enabled;
uniform vec2 frameSize;
uniform vec2 lightCenter;
uniform float radius;
uniform float ambient;
uniform float intensity;
uniform float warmth;
varying vec2 outTexCoord;
void main(){
 vec4 source=texture2D(uMainSampler,outTexCoord);
 if(enabled<.5){gl_FragColor=source;return;}
 // Full camera logical pixels preserve a circle under every viewport scale.
 vec2 point=vec2(outTexCoord.x,1.0-outTexCoord.y)*frameSize;
 float near=clamp(1.0-length(point-lightCenter)/max(radius,1.0),0.0,1.0);
 float core=near*near*(3.0-2.0*near);
 float shoulder=1.0-core;
 float falloff=core+.6*core*shoulder*shoulder*shoulder;
 float illumination=ambient+intensity*falloff;
 // Warm only existing source ink. Black/transparent pixels cannot turn into
 // an additive rectangular veil, and character geometry is never resampled.
 float luma=dot(source.rgb,vec3(.2126,.7152,.0722));
 vec3 warmInk=vec3(luma*1.24,luma*.86,luma*.52);
 vec3 color=mix(source.rgb,warmInk,warmth*falloff)*illumination;
 gl_FragColor=vec4(max(color,vec3(0.0)),source.a);
}`;

export class RadialFireController extends Phaser.Filters.Controller{
 enabled:number|boolean=1;
 heat=0;
 time=0;
  reveal=1;
}

export class RadialFireNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader{
 constructor(manager:Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager){super(NODE_NAME,manager,undefined,RADIAL_FIRE_FRAGMENT);}
 setupUniforms(controller:RadialFireController,_context:Phaser.Renderer.WebGL.DrawingContext):void{
  const field=fireField(controller.heat,controller.time,controller.reveal),uniforms=this.programManager;
  uniforms.setUniform('enabled',controller.enabled===false||controller.enabled===0?0:1);
  uniforms.setUniform('frameSize',[RADIAL_FIRE_FRAME.width,RADIAL_FIRE_FRAME.height]);
  uniforms.setUniform('lightCenter',[field.centerX,field.centerY]);
  uniforms.setUniform('radius',field.radius);
  uniforms.setUniform('ambient',field.ambient);
  uniforms.setUniform('intensity',field.intensity);
  uniforms.setUniform('warmth',field.warmth);
 }
}

/** Filter one surface group, leaving sky emitters and the actual flame outside. */
export function installRadialFireLight(scene:Phaser.Scene,surfaces:Phaser.GameObjects.Container):RadialFireController|null{
 const renderer=scene.game.renderer;
 if(!('gl' in renderer)||!renderer.gl||typeof surfaces.enableFilters!=='function')return null;
 surfaces.enableFilters();
 const camera=surfaces.filterCamera,filters=surfaces.filters;
 if(!camera||!filters)return null;
 // Containers may change bounds as residents move. Pin the filter to the full
 // drawing context so the fire center cannot drift or acquire a box boundary.
 surfaces.filtersFocusContext=true;
 surfaces.filtersAutoFocus=true;
 const nodes=renderer.renderNodes;
 if(!nodes.hasNode(NODE_NAME))nodes.addNodeConstructor(NODE_NAME,RadialFireNode);
 const light=new RadialFireController(camera,NODE_NAME);
 filters.internal.add(light);
 return light;
}

/** Canvas cannot run the shader. Multiply the same radial exposure over the surfaces. */
export function installCanvasFireLight(scene:Phaser.Scene,surfaces:Phaser.GameObjects.Container,scrollX:number){
 const {width,height}=RADIAL_FIRE_FRAME,scale=.5;
 const key='study-live-fire-exposure';
 const texture=scene.textures.exists(key)
  ? scene.textures.get(key) as Phaser.Textures.CanvasTexture
  : scene.textures.createCanvas(key,width*scale,height*scale);
 if(!texture)return null;
 const image=scene.add.image(scrollX,0,texture.key).setOrigin(0,0).setDisplaySize(width,height).setBlendMode('MULTIPLY');
 surfaces.add(image);
 const ctx=texture.context;
 let previousRadius=-1,previousIntensity=-1,previousWarmth=-1;
 return (active:boolean,heat:number,time:number,reveal:number):void=>{
  image.setVisible(active);
  if(!active)return;
  const field=fireField(heat,time,reveal);
  const radius=Math.round(field.radius),intensity=Math.round(field.intensity*100)/100;
  if(radius===previousRadius&&intensity===previousIntensity&&field.warmth===previousWarmth)return;
  previousRadius=radius;previousIntensity=intensity;previousWarmth=field.warmth;
  const x=field.centerX*scale,y=field.centerY*scale;
  const gradient=ctx.createRadialGradient(x,y,0,x,y,radius*scale);
  for(let step=0;step<=16;step++){
   const near=1-step/16,falloff=radialFireFalloff(near);
   const exposure=255*Math.min(1,field.ambient+intensity*falloff),warm=field.warmth*falloff;
   gradient.addColorStop(step/16,`rgb(${Math.round(exposure)}, ${Math.round(exposure*(1-.2*warm))}, ${Math.round(exposure*(1-.45*warm))})`);
  }
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,width*scale,height*scale);
  texture.refresh();
 };
}

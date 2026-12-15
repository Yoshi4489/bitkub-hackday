import type Phaser from 'phaser';
import type { Side } from '../sim';
import { towerStage } from './clocktower';

const terrain = ['board', 'intact', 'damaged', 'critical', 'ruin'];
const assets = (ids: number[]) => [...terrain, ...new Set(ids.map(id => 'hero_' + id))];
export function preloadArena(scene: Phaser.Scene, ids: number[]) {
  for (const name of assets(ids)) {
    if (!scene.cache.binary.exists(name)) scene.load.binary(name, 'assets/arena3d/' + name + '.bin');
  }
}

type Point = { x: number; y: number };
type Mesh = {
  vao: WebGLVertexArrayObject;
  count: number;
  scale: number;
  clips: Record<string, number[][]>;
};
export interface Pose {
  id: number;
  action: string;
  elapsed: number;
  ground: Point;
  yaw: number;
  size: number;
  flash: boolean;
  side: Side;
}

// The sim's top-down coordinates are converted to the same ground plane for
// both ray picking and rendering. The home view is an angled orthographic view.
const HOME = 51 * Math.PI / 180;
const Z_SCALE = 8.76 / 6.75;
const X_SCALE = 640 / 680;
const CX = 360, CY = 532;
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 rgb;
layout(location=2) in float bone;
uniform mat4 joints[24];
uniform vec4 view; // yaw cos/sin, pitch cos/sin
uniform vec3 pan;
uniform vec4 model; // translation and scale
uniform vec3 orientation;
uniform int surface;
out vec3 color;
out vec3 world;
void main(){
  if(surface==2) {
    gl_Position = vec4(gl_VertexID==1 ? 3. : -1.,gl_VertexID==2 ? 3. : -1.,0.,1.);
    color = world = vec3(0.);
    return;
  }
  vec3 local = (joints[int(bone)] * vec4(position * orientation.z, 1.)).xyz;
  local.xz = mat2(orientation.x,orientation.y,-orientation.y,orientation.x)*local.xz;
  world = local * model.w + model.xyz;
  vec2 p = mat2(view.x,view.y,-view.y,view.x)*(world.xz - pan.xy);
  float h = p.y * view.w - world.y * view.z;
  float depth = p.y * view.z + world.y * view.w;
  gl_Position = vec4(p.x*pan.z/360., -(32.+h*pan.z)/500., -depth/2200., 1.);
  color = rgb;
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 color;
in vec3 world;
uniform int surface;
uniform vec4 view;
uniform float hit;
uniform vec3 team;
uniform vec3 actors[24];
uniform vec3 tint;
uniform int count;
uniform vec3 aura;
uniform float phase;
out vec4 outColor;
float stroke(float d, float width) {
  return 1.-smoothstep(width,width+1.4,abs(d));
}
// A brass escapement, concentric dials and streaks racing out of the vanishing point.
vec3 clockwork(){
  float t = phase;
  float pulse = exp(-pow(abs(t-.57)*10.,2.));
  vec2 p = gl_FragCoord.xy-vec2(360.,525.);
  p *= 1.08-.13*t-.16*pulse;
  float r = length(p);
  float a = atan(p.y,p.x);
  float rays = sin(a*56.+t*2.)*.4 + cos(a*21.-t)*.6;
  float glow = exp(-abs(r-216.)*.008);
  vec3 gold = vec3(1.,.69,.29);
  vec3 col = vec3(.024,.028,.068)+aura*(.18+.11*rays+.22*pulse)*glow;
  col += aura*(.64+.16*rays)*exp(-r*r/47000.);
  float dial = a+t*.67;
  float ticks = stroke(sin(30.*dial)*r/30.,1.)*stroke(r-265.,9.);
  float hours = stroke(sin(6.*dial)*r/6.,3.)*stroke(r-255.,19.);
  float rim = stroke(r-280.,1.8)+stroke(r-286.,.4)+stroke(r-230.,.7);
  float teeth = smoothstep(.12,.16,sin(36.*a-13.*t))*stroke(r-326.,12.);
  col += gold*(.83*ticks+hours+.78*rim+.23*teeth+.29*stroke(r-309.,5.));
  col += aura*(.9*stroke(r-221.,1.6)+.47*exp(-abs(r-221.)*.065));
  float k = floor((a+3.15)*27.);
  float rand = fract(sin(k*341.13)*498.4);
  float ray = stroke((fract((a+3.15)*27.)-.5)*r/27.,.5);
  col += mix(aura,gold,rand)*ray*stroke(r-200.-400.*fract(rand-t*(1.+rand)),36.+74.*pulse);
  col += aura*exp(-abs(p.y-.29*p.x)*.037)*(.52+pulse);
  return col*(1.-smoothstep(330.,560.,r)*.87);
}
void main(){
  if(surface==2) {
    outColor = vec4(clockwork(),1.);
    return;
  }
  vec3 normal = normalize(cross(dFdx(world),dFdy(world)));
  vec3 eye = vec3(view.y*view.z,view.w,view.x*view.z);
  if(dot(normal,eye)<0.) normal *= -1.;
  vec3 key = normalize(vec3(-.65,1.,.36));
  float diff = max(dot(key,normal),0.);
  float spec = pow(max(dot(normal,normalize(key+eye)),0.),18.);
  float rim = pow(1.-max(0.,dot(eye,normal)),3.);
  vec3 lit = color*(vec3(.53,.54,.59)+diff*vec3(.72,.66,.56));
  if(surface==0) {
    lit *= .88 - .29*smoothstep(250.,366.,abs(world.x));
    lit *= tint;
    float shadow = 1.;
    for(int i=0;i<24;i++) {
      if(i>=count) break;
      float d = length((world.xz - actors[i].xy - vec2(8.,-4.))*vec2(.93,1.14));
      float ring = abs(length(world.xz - actors[i].xy) - 31.);
      if(ring < 2. && world.y<13.) {
        vec3 faction = mix(vec3(.2,.93,1.), vec3(1.,.33,.21),actors[i].z);
        lit = mix(lit, faction, .95*(1.-smoothstep(1.,2.,ring)));
      }
      shadow = min(shadow,.43+.57*smoothstep(12.,42.,d));
    }
    float base = length(vec2(world.x - 13.,abs(world.z)-507.));
    lit *= shadow*(.42+.58*smoothstep(49.,114.,base));
    if(abs(world.z)<34. && world.y<0.) lit *= vec3(.8,1.45,1.46);
  } else {
    lit += vec3(1.,.8,.46)*spec*.36 + rim*team*.41;
    if(color.r>.94 && color.g<.67) lit = max(lit, color*1.3);
    if(surface==3) {
      lit += aura*(rim*.8+.28*max(-normal.x,0.)) + vec3(1.,.82,.56)*spec*.5;
      lit += aura*.3*exp(-abs(phase-.57)*20.);
    } else lit *= .78+.26*smoothstep(0.,40.,world.y);
  }
  outColor = vec4(mix(lit,vec3(1.,.34,.19),hit),1.);
}`;

export class Arena3D {
  private yaw = 0;
  private pitch = HOME;
  private x = 0;
  private z = 0;
  zoom = 1;
  private meshes = new Map<string, Mesh>();
  private program: WebGLProgram;
  private locations = new Map<string, WebGLUniformLocation>();
  private joints = new Float32Array(24*16);
  private shadows = new Float32Array(72);
  private identity = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  private flashes = [0,0];

  static open(scene: Phaser.Scene, ids: number[], arena: number) {
    const keys = assets(ids);
    if (!keys.every(k => scene.cache.binary.exists(k))) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1000;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
    if (!gl) return null;
    try {
      return new Arena3D(scene, gl, canvas, keys, arena);
    } catch (e) {
      canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      console.warn('Using pre-rendered arena', e);
      return null;
    }
  }

  private constructor(scene: Phaser.Scene, private gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, keys: string[], arena: number) {
    const program = this.program = gl.createProgram()!;
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) || 'Shader error');
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) || 'Link error');
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const palettes = [[1,1,1],[.71,.99,1.18],[1.18,1.04,.81],[.86,.79,1.14]];
    gl.uniform3fv(this.uniform('tint'),palettes[arena] ?? palettes[0]);
    for (const k of keys) this.meshes.set(k,this.mesh(scene.cache.binary.get(k)));
    const overlay = scene.game.canvas;
    const align = () => {
      const rect = overlay.getBoundingClientRect();
      Object.assign(canvas.style,{position:'fixed',pointerEvents:'none',left:rect.left+'px',top:rect.top+'px',
        width:rect.width+'px',height:rect.height*1000/1280+'px'});
    };
    const previous = overlay.style.position;
    overlay.style.position = 'relative';
    align();
    overlay.before(canvas);
    scene.scale.on('resize',align);
    scene.events.once('shutdown', () => {
      scene.scale.off('resize',align);
      canvas.remove();
      overlay.style.position = previous;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    });
  }

  private mesh(data: ArrayBuffer): Mesh {
    const gl = this.gl;
    const start = 4 + new DataView(data).getUint32(0,true);
    const info = JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,start-4)));
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(data,start,info.vertices*10),gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,3,gl.SHORT,false,10,0);
    gl.vertexAttribPointer(1,3,gl.UNSIGNED_BYTE,true,10,6);
    gl.vertexAttribPointer(2,1,gl.UNSIGNED_BYTE,false,10,9);
    for (let i=0;i<3;i++) gl.enableVertexAttribArray(i);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint8Array(data,start+info.vertices*10),gl.STATIC_DRAW);
    return {...info,vao};
  }

  private uniform(key: string) {
    if (!this.locations.has(key)) this.locations.set(key,this.gl.getUniformLocation(this.program,key)!);
    return this.locations.get(key)!;
  }

  reset() { this.x = this.z = this.yaw = 0; this.pitch = HOME; this.zoom = 1; }
  orbit(dx: number,dy: number) {
    this.yaw += dx*.006;
    this.pitch = Math.max(.42,Math.min(1.34,this.pitch + dy*.004));
  }
  private offset(x: number,y: number) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    y /= Math.sin(this.pitch);
    return {x:(c*x+s*y)/this.zoom, z:(c*y-s*x)/this.zoom};
  }
  pan(dx: number,dy: number) {
    const d = this.offset(dx,dy);
    this.x = Math.max(-320,Math.min(320,this.x-d.x));
    this.z = Math.max(-510,Math.min(510,this.z-d.z));
  }
  magnify(p: Point,dy: number) {
    const old = this.zoom;
    this.zoom = Math.min(3,Math.max(.78,old*Math.exp(-dy*.0013)));
    this.pan((p.x-CX)*(1-this.zoom/old),(p.y-CY)*(1-this.zoom/old));
  }
  pick(p: Point) {
    const d = this.offset(p.x-CX,p.y-CY);
    return {x:360+(this.x+d.x)/X_SCALE, y:542.5+(this.z+d.z)/Z_SCALE};
  }
  private screen(x: number,z: number,h: number) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    x -= this.x; z -= this.z;
    return { x:CX+(c*x-s*z)*this.zoom,
      y:CY+((s*x+c*z)*Math.sin(this.pitch)-h*Math.cos(this.pitch))*this.zoom };
  }
  project(p: Point,h=0) { return this.screen((p.x-360)*X_SCALE,(p.y-542.5)*Z_SCALE,h); }
  tower(side: Side) { return this.screen(0,side ? -507 : 507,87); }
  hit(side: Side,now: number) { this.flashes[side] = now+145; }

  private draw(mesh: Mesh,x: number,y: number,z: number,size: number,angle: number,side: Side,hit: number) {
    const gl = this.gl;
    gl.uniform3f(this.uniform('orientation'),Math.cos(angle),Math.sin(angle),1/mesh.scale);
    gl.uniform4f(this.uniform('model'),x,y,z,size);
    gl.uniform3f(this.uniform('team'),side ? 1 : .32,side ? .34 : .87,side ? .2 : 1);
    gl.uniform1f(this.uniform('hit'),hit);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  }

  private pose(mesh: Mesh, action: string, t: number) {
    const frames = mesh.clips[action] ?? mesh.clips.attack;
    const loop = action==='move' || action==='idle';
    const i = loop ? Math.floor(t)%frames.length : Math.min(frames.length-1,Math.floor(t));
    const a = frames[i], b = frames[i+1] || (loop ? frames[0] : a);
    const mix = t-Math.floor(t);
    for (let j=0;j<a.length;j++) this.joints[j] = a[j]+(b[j]-a[j])*mix;
    this.gl.uniformMatrix4fv(this.uniform('joints'),false,this.joints);
  }

  // Independent of the player's saved orbit, zoom and pan.
  ultimate(id: number, side: Side, color: number, t: number) {
    const gl = this.gl, mesh = this.meshes.get('hero_'+id)!;
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(this.uniform('surface'),2);
    gl.uniform3f(this.uniform('aura'),(color>>16)/255,((color>>8)&255)/255,(color&255)/255);
    gl.uniform1f(this.uniform('phase'),t);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    const enter = (1-Math.min(1,t*2.2))**3;
    const release = Math.exp(-Math.abs(t-.57)*12);
    const pitch = .16+.25*enter-.19*release;
    gl.uniform4f(this.uniform('view'),1,0,Math.cos(pitch),Math.sin(pitch));
    gl.uniform3f(this.uniform('pan'),0,0,1);
    gl.uniform1i(this.uniform('surface'),3);
    const height = [.94,1.22,1.12,1.07,.64,.76,1.4,.94,1.16,.75,1.18,1.21][id];
    const size = Math.min(700,592/height)*(1+.63*enter+.12*release+.05*t);
    const yaw = Math.PI/2 + (id===0 ? .82 : .48) + enter*.86 - .64*t;
    this.pose(mesh,'ultimate',t*((mesh.clips.ultimate?.length ?? 5)-1));
    const lift = [0,3].includes(id) ? Math.sin(Math.PI*Math.max(0,(t-.4)/.6))*.104 : 0;
    this.draw(mesh,0,65-size*(height*(.5+.17*enter)+lift),0,size,yaw,side,0);
  }

  render(units: Pose[],hp: number[],max: number,now: number) {
    const gl = this.gl;
    gl.clearColor(.09,.08,.1,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(this.uniform('view'),Math.cos(this.yaw),Math.sin(this.yaw),Math.cos(this.pitch),Math.sin(this.pitch));
    gl.uniform3f(this.uniform('pan'),this.x,this.z,this.zoom);
    gl.uniformMatrix4fv(this.uniform('joints'),false,this.identity);
    for (let i=0;i<Math.min(24,units.length);i++) {
      this.shadows[i*3+2] = units[i].side;
      this.shadows[i*3] = (units[i].ground.x-360)*X_SCALE;
      this.shadows[i*3+1] = (units[i].ground.y-542.5)*Z_SCALE;
    }
    gl.uniform3fv(this.uniform('actors'),this.shadows);
    gl.uniform1i(this.uniform('count'),Math.min(24,units.length));
    gl.uniform1i(this.uniform('surface'),0);
    this.draw(this.meshes.get('board')!,0,0,0,1,0,0,0);
    gl.uniform1i(this.uniform('surface'),1);
    for (const side of [0,1] as const) {
      const stage = towerStage(hp[side],max);
      this.draw(this.meshes.get(stage)!,0,11,side ? -507 : 507,side ? 32 : 36,side ? 0 : Math.PI,side,now<this.flashes[side] ? .5 : 0);
    }
    for (const unit of units) {
      const mesh = this.meshes.get('hero_'+unit.id)!;
      this.pose(mesh,unit.action,unit.elapsed/100);
      this.draw(mesh,(unit.ground.x-360)*X_SCALE,5,(unit.ground.y-542.5)*Z_SCALE,76*unit.size,unit.yaw,unit.side,unit.flash ? .61 : 0);
    }
  }
}

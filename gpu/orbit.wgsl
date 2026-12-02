// Energy Orbit: a single closed magnetic flux surface. The nearest ray hit
// occludes the back of the torus; field lines follow its two angular coordinates.
struct OrbitParams {
 viewport: vec4f, dynamics: vec4f,
 background: vec4f, low: vec4f, primary: vec4f, secondary: vec4f,
 highlight: vec4f,
}
@group(0) @binding(0) var<uniform> params: OrbitParams;
const TAU = 6.28318530718;
const MAJOR = 0.752;
const TUBE = 0.234;

fn rotate(p: vec2f, c: f32, s: f32) -> vec2f {
 return vec2f(c*p.x-s*p.y,s*p.x+c*p.y);
}

// Low harmonics gently lift and widen alternate quadrants of the centerline.
fn section(p: vec3f, wave: vec2f) -> vec2f {
 let radius=length(p.xy);
 let dir=p.xy/max(0.0001,radius);
 let twice=vec2f(dir.x*dir.x-dir.y*dir.y,2.0*dir.x*dir.y);
 return vec2f(radius-MAJOR-0.028*dot(twice,wave),
              p.z-0.052*dot(twice,vec2f(-wave.y,wave.x)));
}

struct SurfaceHit { point: vec3f, distance: f32 }
fn trace(origin: vec3f, ray: vec3f, wave: vec2f, start: f32, end: f32, pixel: f32) -> SurfaceHit {
 var t=start; var best=10.0; var point=origin+ray*t;
 for(var i=0;i<64;i++){
  let p=origin+ray*t;
  let distance=length(section(p,wave))-TUBE;
  if(distance<best){best=distance;point=p;}
  if(distance<pixel*0.06 || t>end){break;}
  // Once the ray has passed a near tangent we already have its AA coverage.
  if(best<pixel && distance>best+pixel){break;}
  t+=max(distance*0.85,pixel*0.06);
 }
 return SurfaceHit(point,best);
}

fn background(world: vec2f, tint: vec3f) -> vec3f {
 let light=exp(-dot(world*vec2f(1.65,2.4),world*vec2f(1.65,2.4)));
 return vec3f(0.0026,0.0036,0.0055)+tint*light*0.019;
}

// Explicit screen footprint keeps contour spacing stable at both silhouettes.
fn filament(cycles: f32, footprint: f32, width: f32) -> f32 {
 let distance=abs(fract(cycles+0.5)-0.5);
 let aa=clamp(footprint*0.5,0.013,0.49);
 let line=1.0-smoothstep(width-aa,width+aa,distance);
 return mix(line,2.0*width,smoothstep(0.40,0.88,footprint));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
 let time=params.dynamics.x;
 let seed=params.dynamics.y;
 let energy=clamp(params.dynamics.w,0.0,1.0);
 let size=params.viewport.xy;
 let radius=min(size.x*0.41,size.y*0.34);
 let pixel=1.0/max(radius,1.0);
 let screen=(uv-vec2f(0.5,0.44))*size*pixel;
 let exposure=params.dynamics.z*(1.0+0.05*energy);
 let sky=background(screen,params.low.rgb);
 let bound=1.03;
 if(dot(screen,screen)>bound*bound){return vec4f(sky*exposure,1.0);}
 let phase=seed*0.013+time*0.026;
 let wave=vec2f(cos(phase),sin(phase));
 let roll=-0.314+0.036*sin(phase*0.7);
 let incline=0.83+0.044*sin(phase);
 let rotated=rotate(screen,cos(roll),-sin(roll));
 let c=cos(incline);let s=sin(incline);
 let origin=vec3f(rotated.x,rotated.y*c,-rotated.y*s);
 let view=vec3f(0.0,s,c);
 let limit=sqrt(max(0.0,bound*bound-dot(screen,screen)));
 let hit=trace(origin,-view,wave,-limit,limit,pixel);
 if(hit.distance>pixel*0.85){return vec4f(sky*exposure,1.0);}
 let p=hit.point;
 let u=atan2(p.y,p.x);
 let d=normalize(p.xy);
 let radial=vec3f(d,0);let azimuth=vec3f(-d.y,d.x,0.0);
 let q=section(p,wave);
 let v=atan2(q.y,q.x);
 let tubeDir=normalize(q);
 let radiusAtHit=length(p.xy);
 let slope=-2.0*0.028*sin(2.0*u-phase)*tubeDir.x+2.0*0.052*cos(2.0*u-phase)*tubeDir.y;
 let normal=normalize(radial*tubeDir.x+vec3f(0,0,tubeDir.y)-azimuth*slope/radiusAtHit);
 let facing=max(0.001,abs(dot(normal,view)));
 let poloidal=-radial*tubeDir.y+vec3f(0,0,tubeDir.x);
 // A shallow helical winding gives the nested curves direction. Slow changes
 // in their pitch travel around the ring instead of rotating the whole object.
 let flow=u*2.0-phase+0.45*sin(v+u+time*0.052);
 let track=v+0.62*sin(flow)+0.16*sin(u*3.0-v+phase*0.5);
 let frequency=28.0/TAU;
 let cycles=track*frequency;
 let dv=1.0+0.279*cos(flow)*cos(v+u+time*0.052)-0.16*cos(u*3.0-v+phase*0.5);
 let du=0.62*cos(flow)*(2.0+0.45*cos(v+u+time*0.052))+0.48*cos(u*3.0-v+phase*0.5);
 let gradient=frequency*(poloidal*dv/TUBE+azimuth*du/radiusAtHit);
 let footprint=pixel*length(gradient-normal*dot(gradient,view)/facing);
 let lines=filament(cycles,footprint,0.105);
 let fine=filament(cycles*2.0+0.31,footprint*2.0,0.060);
 let key=normalize(vec3f(-0.73,-0.45,0.62));
 let diffuse=max(0.0,dot(key,normal));
 let direction=0.5+0.5*dot(d,normalize(vec2f(-0.85,-0.52)));
 let near=smoothstep(-0.68,0.66,dot(p,view));
 let depth=0.46+0.54*near;
 let tint=mix(params.secondary.rgb,params.primary.rgb,0.13+0.84*direction);
 let grazing=pow(1.0-facing,2.15);
 let rim=grazing*(0.12+0.88*direction)*(0.26+0.74*diffuse);
 let drift=0.18*sin(phase)+time*0.021+0.22*sin(time*0.041);
 let sweepAngle=u+2.30+0.48*sin(v+0.2)+drift;
 let sweep=pow(0.5+0.5*cos(sweepAngle),9.0);
 let inner=pow(max(0.0,-tubeDir.x),1.65);
 let insideLight=inner*pow(0.5+0.5*cos(u-0.67+drift*0.38),5.0);
 let family=pow(0.5+0.5*cos(track*4.0+0.60*sin(u-phase)),3.0);
 let glint=pow(0.5+0.5*cos(track*3.0-u*2.0+drift),2.0);
 let strands=lines*(0.17+0.80*family+0.45*diffuse)+fine*(0.06+0.15*glint);
 // Concentrate spectral energy along a short grazing arc; the far side
 // stays indigo, and reflected light catches only the inner lip opposite it.
 let caustic=sweep*(0.20+0.80*diffuse)*(0.47+0.53*glint);
 let body=tint*(0.018+0.075*diffuse+0.15*caustic)+params.low.rgb*(0.095+0.12*near);
 let emission=tint*strands*(0.85+3.20*caustic+0.8*insideLight);
 let ice=params.highlight.rgb*(rim*(0.66+1.65*sweep)+caustic*(0.19+1.65*lines+0.35*fine)
          +insideLight*(0.07+0.36*lines+0.22*grazing));
 let lit=(body+emission+ice)*depth;
 let coverage=1.0-smoothstep(pixel*0.06,pixel*0.85,hit.distance);
 return vec4f(mix(sky,lit,coverage)*exposure,1.0);
}

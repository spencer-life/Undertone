// Energy Orbit: a single closed magnetic flux surface. The nearest ray hit
// occludes the back of the torus; field lines follow its two angular coordinates.
struct OrbitParams {
 viewport: vec4f, dynamics: vec4f, bands: vec4f,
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
 return vec2f(radius-MAJOR-0.045*dot(twice,wave),
              p.z-0.078*dot(twice,vec2f(-wave.y,wave.x)));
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

// Explicit screen footprint keeps contour spacing stable at both silhouettes.
fn filament(cycles: f32, footprint: f32, width: f32) -> f32 {
 let distance=abs(fract(cycles+0.5)-0.5);
 let aa=clamp(footprint*0.5,0.013,0.49);
 let line=1.0-smoothstep(width-aa,width+aa,distance);
 return mix(line,2.0*width,smoothstep(0.40,0.88,footprint));
}

// Curves are grouped into streams. A long travelling highlight makes each
// group drift along its orbit rather than flicker on and off across the frame.
fn stream(world: vec2f, stretch: vec2f, phase: f32, bend: f32, bands: vec4f) -> vec2f {
 let q=world*stretch;
 let radius=length(q);
 let direction=q/max(radius,0.001);
 let twice=vec2f(direction.x*direction.x-direction.y*direction.y,2.0*direction.x*direction.y);
 let wave=vec2f(cos(phase),sin(phase));
 let warp=dot(twice,wave)*bend+0.055*sin(q.x*2.3+q.y+phase*0.58);
 let shell=(radius+warp)*(1.47-0.07*bands.x)-phase*0.09;
 let packet=fract(shell)-0.5;
 let width=0.21+0.03*bands.y;
 let envelope=exp(-packet*packet/(width*width));
 let cycles=shell*12.0+0.28*dot(direction,wave)+0.34*sin(shell*TAU);
 let wire=filament(cycles,fwidth(cycles),0.092);
 let sheen=pow(0.5+0.5*dot(direction,vec2f(wave.y,-wave.x)),2.0);
 let light=envelope*(0.16+0.84*sheen)*smoothstep(0.40,0.92,radius);
 return vec2f(light,light*wire);
}

fn magneticField(world: vec2f, phase: f32, bands: vec4f) -> vec3f {
 let near=stream(rotate(world,0.94,0.342),vec2f(0.86,1.49),phase,0.14,bands);
 let far=stream(rotate(world+vec2f(0.09,-0.12),0.84,0.543),vec2f(0.92,1.34),phase*0.57+2.3,0.18,bands);
 let nearColor=mix(params.primary.rgb,params.highlight.rgb,0.17);
 let farColor=mix(params.secondary.rgb,params.primary.rgb,0.14);
 let halo=exp(-0.90*dot(world-vec2f(-0.45,-0.20),world-vec2f(-0.45,-0.20)));
 return params.background.rgb*0.72+params.low.rgb*(0.055+0.17*halo)
       +nearColor*(near.x*0.078+near.y*(0.48+0.095*bands.z))
       +farColor*(far.x*0.045+far.y*0.29);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
 let time=params.dynamics.x;
 let seed=params.dynamics.y;
 let bands=params.bands;
 let size=params.viewport.xy;
 let radius=min(size.x*0.59,size.y*0.48)*(1.0+0.045*bands.x);
 let pixel=1.0/max(radius,1.0);
 let lift=0.035*smoothstep(1.0,1.6,size.x/size.y);
 let screen=(uv-vec2f(0.5,0.43-lift))*size*pixel;
 let exposure=params.dynamics.z;
 let seedPhase=seed*0.013;
 let phase=seedPhase+time*0.10;
 // Ease the current into shadow behind the centered listening readout.
 let shade=1.0-0.42*exp(-36.0*(uv.x-0.5)*(uv.x-0.5))*smoothstep(0.61,0.84,uv.y);
 let sky=magneticField(screen,phase,bands)*shade;
 let bound=1.05;
 if(dot(screen,screen)>bound*bound){return vec4f(sky*exposure,1.0);}
 let wave=vec2f(cos(phase),sin(phase));
 let roll=-0.34+0.34*cos(seedPhase+time*0.105);
 let incline=0.87+0.255*sin(seedPhase+time*0.125-1.25);
 let rotated=rotate(screen,cos(roll),-sin(roll));
 let c=cos(incline);let s=sin(incline);
 // Undo the inclination of the centerline first. Points farther than the
 // projected tube width from it are clear sky, including most of the aperture.
 let annulus=length(vec2f(rotated.x,rotated.y/c));
 let projectedWidth=0.045+(TUBE+0.078*s+pixel)/c;
 if(abs(annulus-MAJOR)>projectedWidth){return vec4f(sky*exposure,1.0);}
 let origin=vec3f(rotated.x,rotated.y*c,-rotated.y*s);
 let view=vec3f(0.0,s,c);
 let limit=sqrt(max(0.0,bound*bound-dot(screen,screen)));
 // A tilted slab bounds the lifted ring. Start at its front face rather than
 // marching empty space, especially now that the sculpture fills the frame.
 let halfHeight=TUBE+0.078+pixel;
 let start=max(-limit,(origin.z-halfHeight)/c);
 let end=min(limit,(origin.z+halfHeight)/c);
 if(start>end){return vec4f(sky*exposure,1.0);}
 let hit=trace(origin,-view,wave,start,end,pixel);
 if(hit.distance>pixel*0.85){return vec4f(sky*exposure,1.0);}
 let p=hit.point;
 let u=atan2(p.y,p.x);
 let d=normalize(p.xy);
 let radial=vec3f(d,0);let azimuth=vec3f(-d.y,d.x,0.0);
 let q=section(p,wave);
 let v=atan2(q.y,q.x);
 let tubeDir=normalize(q);
 let radiusAtHit=length(p.xy);
 let slope=-2.0*0.045*sin(2.0*u-phase)*tubeDir.x+2.0*0.078*cos(2.0*u-phase)*tubeDir.y;
 let normal=normalize(radial*tubeDir.x+vec3f(0,0,tubeDir.y)-azimuth*slope/radiusAtHit);
 let facing=max(0.001,abs(dot(normal,view)));
 let poloidal=-radial*tubeDir.y+vec3f(0,0,tubeDir.x);
 // A shallow helical winding gives the nested curves direction. Slow changes
 // in their pitch travel around the ring instead of rotating the whole object.
 let flow=u*2.0-phase+0.45*sin(v+u+time*0.108)+bands.y*0.17;
 let track=v+0.62*sin(flow)+0.16*sin(u*3.0-v+phase*0.5);
 let frequency=28.0/TAU;
 let cycles=track*frequency;
 let dv=1.0+0.279*cos(flow)*cos(v+u+time*0.108)-0.16*cos(u*3.0-v+phase*0.5);
 let du=0.62*cos(flow)*(2.0+0.45*cos(v+u+time*0.108))+0.48*cos(u*3.0-v+phase*0.5);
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
 let drift=0.23*sin(phase)+time*0.105+0.22*sin(time*0.071);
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
 let emission=tint*strands*(0.85+(3.20+0.65*bands.w+0.25*params.dynamics.w)*caustic+0.8*insideLight);
 let ice=params.highlight.rgb*(rim*(0.66+1.65*sweep)+caustic*(0.19+1.65*lines+0.35*fine)
          +insideLight*(0.07+(0.36+0.65*bands.z)*lines+0.22*grazing));
 let lit=(body+emission+ice)*depth;
 let coverage=1.0-smoothstep(pixel*0.06,pixel*0.85,hit.distance);
 return vec4f(mix(sky,lit,coverage)*exposure,1.0);
}

import{b as j,c as Y,h as _,i as z,k as J,m as $,n as q,p as K}from"./c-chunk-7HEBHP6R.js";var Q={wide:{aspect:2.6,top:.6,heat:[1,.72,1.18,.86],racks:[[.13,.23,-1],[.33,.43,1],[.57,.67,-1],[.77,.87,1]],cold:[[.23,.33],[.67,.77]]},tall:{aspect:1.2,top:.58,heat:[1,.8],racks:[[.16,.34,-1],[.66,.84,1]],cold:[[.34,.66]]}},te=`#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`,T=`#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform vec4 uRack[4]; uniform vec2 uCold[2]; uniform int uRacks, uColds; uniform float uTop;
float rackHeat = 1.0;
float inRack(vec2 p, out float dir) {
  dir = 0.0;
  for (int i = 0; i < 4; i++) { if (i >= uRacks) break; if (p.x > uRack[i].x && p.x < uRack[i].y && p.y < uTop) { dir = uRack[i].z; rackHeat = uRack[i].w; return 1.0; } }
  return 0.0;
}
float inCold(float x) {
  for (int i = 0; i < 2; i++) { if (i >= uColds) break; if (x > uCold[i].x && x < uCold[i].y) return 1.0; }
  return 0.0;
}
/* the ceiling is open (a return grille) above every hot aisle: wherever there is neither a rack nor a cold aisle */
float openTop(float x) { float d; return (inCold(x) > 0.5 || inRack(vec2(x, 0.0), d) > 0.5) ? 0.0 : 1.0; }
`,re=T+`
uniform sampler2D uVel; uniform float uDt, uInvA;
void main() { vec2 v = texture(uVel, vUv).xy; o = vec4(texture(uVel, vUv - uDt * v * vec2(uInvA, 1.0)).xy * 0.999, 0.0, 1.0); }`,oe=T+`
uniform sampler2D uVel, uTemp; uniform float uDt, uInvA, uTime; uniform vec2 uPoint, uPush, uTexel;
void main() {
  vec2 v = texture(uVel, vUv).xy; float T = texture(uTemp, vUv).r;
  v.y += uDt * 0.55 * (T - 0.42);
  v.x += uDt * 0.07 * smoothstep(uTop, 1.0, vUv.y) * sin(uTime * 0.19 + vUv.x * 4.7) * sin(uTime * 0.071 + 1.3);
  float dir; if (inRack(vUv, dir) > 0.5) v = mix(v, vec2(dir * 0.05, 0.0), 0.35);
  vec2 d = (vUv - uPoint) * vec2(1.0 / uInvA, 1.0);
  v += uPush * exp(-dot(d, d) / 0.004);
  if (vUv.x < uTexel.x * 1.5 || vUv.x > 1.0 - uTexel.x * 1.5) v.x = 0.0;
  if (vUv.y < uTexel.y * 2.5) v = inCold(vUv.x) > 0.5 ? vec2(0.0, 0.34) : vec2(v.x * 0.5, 0.0);
  if (vUv.y > 1.0 - uTexel.y * 1.5 && openTop(vUv.x) < 0.5) v.y = min(v.y, 0.0);
  o = vec4(clamp(v, -1.5, 1.5), 0.0, 1.0);
}`,ie=T+`
uniform sampler2D uVel; uniform vec2 uTexel;
void main() {
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uVel, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVel, vUv - vec2(0.0, uTexel.y)).y, t = texture(uVel, vUv + vec2(0.0, uTexel.y)).y;
  if (vUv.x - uTexel.x < 0.0) l = 0.0; if (vUv.x + uTexel.x > 1.0) r = 0.0;
  if (vUv.y - uTexel.y < 0.0) b = inCold(vUv.x) > 0.5 ? 0.34 : 0.0;
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`,ue=T+`
uniform sampler2D uP, uDiv; uniform vec2 uTexel;
void main() {
  float l = texture(uP, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uP, vUv - vec2(0.0, uTexel.y)).x, t = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  if (vUv.y + uTexel.y > 1.0 && openTop(vUv.x) > 0.5) t = 0.0;
  o = vec4((l + r + b + t - texture(uDiv, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`,ne=T+`
uniform sampler2D uP, uVel; uniform vec2 uTexel;
void main() {
  float l = texture(uP, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uP, vUv - vec2(0.0, uTexel.y)).x, t = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  if (vUv.y + uTexel.y > 1.0 && openTop(vUv.x) > 0.5) t = 0.0;
  vec2 v = texture(uVel, vUv).xy - 0.5 * vec2(r - l, t - b);
  if (vUv.x < uTexel.x * 1.5 || vUv.x > 1.0 - uTexel.x * 1.5) v.x = 0.0;
  if (vUv.y < uTexel.y * 1.5) v = inCold(vUv.x) > 0.5 ? vec2(0.0, 0.34) : vec2(v.x, 0.0);
  o = vec4(v, 0.0, 1.0);
}`,ae=T+`
uniform sampler2D uVel, uTemp; uniform float uDt, uInvA, uTime; uniform vec2 uRes;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 v = texture(uVel, vUv).xy;
  vec2 s = texture(uTemp, vUv - uDt * v * vec2(uInvA, 1.0)).rg;
  float T = mix(s.r, 0.45, uDt * 0.2);
  float dir; if (inRack(vUv, dir) > 0.5) T = min(1.0, T + uDt * 0.42 * rackHeat);
  if (vUv.y < 0.05 && inCold(vUv.x) > 0.5) T = mix(T, 0.0, 0.5);
  float n = hash(floor(vUv * uRes) + floor(uTime * 30.0) * 7.13);
  o = vec4(T, mix(s.g, n, 0.034), 0.0, 1.0);
}`,ve=T+`
uniform sampler2D uVel, uTemp; uniform vec3 uGround;
vec3 ramp(float t) {
  vec3 c0 = vec3(0.10, 0.46, 1.0), c1 = vec3(0.42, 0.74, 1.0), c2 = vec3(0.86, 0.88, 0.92), c3 = vec3(1.0, 0.66, 0.28), c4 = vec3(1.0, 0.30, 0.10);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.3, t));
  c = mix(c, c2, smoothstep(0.3, 0.5, t));
  c = mix(c, c3, smoothstep(0.5, 0.75, t));
  return mix(c, c4, smoothstep(0.75, 1.0, t));
}
void main() {
  vec2 s = texture(uTemp, vUv).rg; float sp = length(texture(uVel, vUv).xy);
  float streak = smoothstep(0.41, 0.60, s.g);
  float off = smoothstep(0.02, 0.46, abs(s.r - 0.45));
  float move = smoothstep(0.0, 0.16, sp);
  vec3 tint = ramp(s.r);
  float k = (0.06 + 0.94 * off) * (0.22 + 0.78 * streak) * (0.4 + 0.6 * move);
  vec3 c = uGround + tint * k * 0.92;
  c += tint * off * off * 0.10;
  c += vec3(0.55, 0.6, 0.7) * (1.0 - off) * streak * move * 0.07;
  float dir; if (inRack(vUv, dir) > 0.5) c = mix(uGround * 0.85, c, 0.42);
  o = vec4(c, 1.0);
}`;function ce(c){let u=c.querySelector("canvas");if(!u||j()&&!_)return null;let v=c.dataset.hall==="tall"?Q.tall:Q.wide,e=u.getContext("webgl2",{antialias:!1,alpha:!1,powerPreference:"high-performance",failIfMajorPerformanceCaveat:!q}),U=!1,s=()=>{U=!0,c.classList.remove("is-live"),c.classList.add("is-still")};if(!e||!(e.getExtension("EXT_color_buffer_float")||e.getExtension("EXT_color_buffer_half_float")))return s(),null;u.addEventListener("webglcontextlost",r=>{r.preventDefault(),s()});let L=(r,t)=>{let o=e.createShader(r);return e.shaderSource(o,t),e.compileShader(o),e.getShaderParameter(o,e.COMPILE_STATUS)?o:(s(),null)},I=L(e.VERTEX_SHADER,te),f=r=>{let t=L(e.FRAGMENT_SHADER,r);if(!I||!t)return null;let o=e.createProgram();if(e.attachShader(o,I),e.attachShader(o,t),e.bindAttribLocation(o,0,"aPos"),e.linkProgram(o),!e.getProgramParameter(o,e.LINK_STATUS))return s(),null;let i={},a=e.getProgramParameter(o,e.ACTIVE_UNIFORMS);for(let d=0;d<a;d++){let p=e.getActiveUniform(o,d).name.replace(/\[0\]$/,"");i[p]=e.getUniformLocation(o,p)}return{p:o,u:i}},x={advV:f(re),force:f(oe),div:f(ie),jac:f(ue),proj:f(ne),advT:f(ae),show:f(ve)};if(U)return null;e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0);let y=Y(),E=y?80:104,g=Math.round(E*v.aspect),D=y?220:400,M=Math.round(D*v.aspect),w=(r,t,o)=>{let i=e.createTexture();e.bindTexture(e.TEXTURE_2D,i),e.texImage2D(e.TEXTURE_2D,0,e.RGBA16F,r,t,0,e.RGBA,e.HALF_FLOAT,null);for(let[d,p]of[[e.TEXTURE_MIN_FILTER,e.LINEAR],[e.TEXTURE_MAG_FILTER,e.LINEAR],[e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE],[e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE]])e.texParameteri(e.TEXTURE_2D,d,p);let a=e.createFramebuffer();return e.bindFramebuffer(e.FRAMEBUFFER,a),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,i,0),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE&&s(),e.viewport(0,0,r,t),e.clearColor(...o),e.clear(e.COLOR_BUFFER_BIT),{t:i,f:a,w:r,h:t}},F=(r,t,o)=>{let i=w(r,t,o),a=w(r,t,o);return{get read(){return i},get write(){return a},swap(){[i,a]=[a,i]}}},n=F(g,E,[0,0,0,1]),P=F(g,E,[0,0,0,1]),R=F(M,D,[.45,.5,0,1]),S=w(g,E,[0,0,0,1]);if(U)return null;let O=new Float32Array(16);v.racks.forEach((r,t)=>O.set([r[0],r[1],r[2],v.heat[t]],t*4));let B=new Float32Array(4);v.cold.forEach((r,t)=>B.set(r,t*2));let X=(getComputedStyle(c).getPropertyValue("--cfd-ground")||"").trim(),b=/^#[0-9a-f]{6}$/i.test(X)?[1,3,5].map(r=>parseInt(X.slice(r,r+2),16)/255):[.085,.085,.09],k=0,m=(r,t,o)=>{e.useProgram(r.p);let i=r.u;e.uniform4fv(i.uRack,O),e.uniform2fv(i.uCold,B),e.uniform1i(i.uRacks,v.racks.length),e.uniform1i(i.uColds,v.cold.length),e.uniform1f(i.uTop,v.top),i.uTexel&&e.uniform2f(i.uTexel,1/g,1/E),i.uInvA&&e.uniform1f(i.uInvA,1/v.aspect);let a=0;o(i,(p,ee)=>{p&&(e.activeTexture(e.TEXTURE0+a),e.bindTexture(e.TEXTURE_2D,ee.t),e.uniform1i(p,a++))}),t?(e.bindFramebuffer(e.FRAMEBUFFER,t.f),e.viewport(0,0,t.w,t.h)):(e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,u.width,u.height)),e.drawArrays(e.TRIANGLES,0,3)},l={x:.5,y:.5,px:0,py:0},G=y?16:26,C=r=>{k+=r,m(x.advV,n.write,(t,o)=>{o(t.uVel,n.read),e.uniform1f(t.uDt,r)}),n.swap(),m(x.force,n.write,(t,o)=>{o(t.uVel,n.read),o(t.uTemp,R.read),e.uniform1f(t.uDt,r),e.uniform1f(t.uTime,k),e.uniform2f(t.uPoint,l.x,l.y),e.uniform2f(t.uPush,l.px,l.py)}),n.swap(),l.px*=.6,l.py*=.6,m(x.div,S,(t,o)=>{o(t.uVel,n.read)});for(let t=0;t<G;t++)m(x.jac,P.write,(o,i)=>{i(o.uP,P.read),i(o.uDiv,S)}),P.swap();m(x.proj,n.write,(t,o)=>{o(t.uP,P.read),o(t.uVel,n.read)}),n.swap(),m(x.advT,R.write,(t,o)=>{o(t.uVel,n.read),o(t.uTemp,R.read),e.uniform1f(t.uDt,r),e.uniform1f(t.uTime,k),e.uniform2f(t.uRes,M,D)}),R.swap()},h=()=>m(x.show,null,(r,t)=>{t(r.uVel,n.read),t(r.uTemp,R.read),e.uniform3f(r.uGround,b[0],b[1],b[2])}),H=()=>{let r=Math.min(window.devicePixelRatio||1,y?1.5:2),t=Math.round(u.clientWidth*r),o=Math.round(u.clientHeight*r);t&&o&&(u.width!==t||u.height!==o)&&(u.width=t,u.height=o)};for(let r=0;r<(_?900:260);r++)C(1/60);if(H(),h(),U||e.getError()!==e.NO_ERROR)return s(),null;if(c.classList.add("is-live"),_)return window.__cfdShot=()=>(h(),u.toDataURL("image/webp",.9)),null;let N=!1,W=!1,Z=$(r=>{if(r===1)G=10;else{V.stop(),s();try{e.getExtension("WEBGL_lose_context").loseContext()}catch{}}}),V=K((r,t,o)=>{C(Math.min(r,1/40)),h(),Z(o)},()=>N&&!W&&!U&&!document.hidden);new ResizeObserver(()=>{H(),h()}).observe(u),z(c,r=>{N=r,V.kick()}),J(c,"the airflow simulation",r=>{W=r,V.kick()});let A=null;return u.addEventListener("pointermove",r=>{let t=u.getBoundingClientRect(),o=(r.clientX-t.left)/t.width,i=1-(r.clientY-t.top)/t.height;A&&(l.px=Math.max(-1,Math.min(1,(o-A.x)*v.aspect*9)),l.py=Math.max(-1,Math.min(1,(i-A.y)*9))),l.x=o,l.y=i,A={x:o,y:i}},{passive:!0}),u.addEventListener("pointerleave",()=>{A=null}),{step:C,show:h}}export{Q as HALL,ce as mountCFD};

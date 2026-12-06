/**
 * GLSL for baking tileable PBR textures on the GPU (colour / height / roughness).
 * Every noise call takes an integer period so the baked textures wrap seamlessly.
 * Colours are authored in sRGB and converted to linear on output (the render
 * target stores sRGB8, so precision is preserved).
 */
export const BAKE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const BAKE_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform int uKind;
  uniform int uChannel;
  uniform float uSeed;
  uniform float uParam;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  uniform vec3 uD;

  float h21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031 + uSeed * 0.0173);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec2 h22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + uSeed * 0.0173);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }
  float vnoise(vec2 uv, vec2 per) {
    vec2 f = uv * per;
    vec2 i = floor(f);
    vec2 t = f - i;
    vec2 i0 = mod(i, per);
    vec2 i1 = mod(i + 1.0, per);
    float a = h21(i0);
    float b = h21(vec2(i1.x, i0.y));
    float c = h21(vec2(i0.x, i1.y));
    float d = h21(i1);
    vec2 s = t * t * (3.0 - 2.0 * t);
    return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
  }
  float fbm(vec2 uv, vec2 per, int oct) {
    float s = 0.0;
    float a = 0.5;
    float n = 0.0;
    for (int o = 0; o < 7; o++) {
      if (o >= oct) break;
      s += vnoise(uv, per) * a;
      n += a;
      a *= 0.5;
      per *= 2.0;
    }
    return s / n;
  }
  // x = F1, y = F2, z = random id of nearest cell
  vec3 worley(vec2 uv, float per) {
    vec2 f = uv * per;
    vec2 i = floor(f);
    float f1 = 9.0;
    float f2 = 9.0;
    float id = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 c = i + vec2(float(x), float(y));
        vec2 w = mod(c, per);
        vec2 d = c + h22(w) - f;
        float dd = dot(d, d);
        if (dd < f1) { f2 = f1; f1 = dd; id = h21(w + 7.0); }
        else if (dd < f2) { f2 = dd; }
      }
    }
    return vec3(sqrt(f1), sqrt(f2), id);
  }
  float rand1(float i) { return h21(vec2(i, 17.0)); }

  vec3 col = vec3(0.5);
  float hgt = 0.5;
  float rgh = 1.0;

  // ---------------------------------------------------------------- metals
  // uA lo, uB hi, uC tarnish, uParam: 1 = hammered
  void metal(vec2 uv) {
    float tarn = fbm(uv, vec2(4.0), 5);
    float brush = vnoise(uv, vec2(2.0, 256.0)) * 0.55 + vnoise(uv, vec2(4.0, 512.0)) * 0.3 + vnoise(uv, vec2(1.0, 1024.0)) * 0.15;
    col = mix(uA, uB, clamp(brush * 0.75 + (1.0 - tarn) * 0.45 - 0.1, 0.0, 1.0));
    float t = smoothstep(0.52, 0.78, tarn) * 0.5;
    col = mix(col, uC, t);
    hgt = 0.5 + (brush - 0.5) * 0.3;
    if (uParam > 0.5) {
      vec3 w = worley(uv, 16.0);
      float dimple = smoothstep(0.0, 0.75, w.x);
      hgt += (dimple - 0.6) * 0.45;
      col *= 0.94 + dimple * 0.1;
    }
    // Fine micro-scratches
    float scratch = smoothstep(0.93, 1.0, vnoise(uv * vec2(1.0, 0.25) + vec2(uv.y * 0.6, 0.0), vec2(64.0, 2.0)));
    col *= 1.0 + scratch * 0.12;
    rgh = 0.55 + t * 0.8 + (1.0 - brush) * 0.12 - scratch * 0.1;
  }

  // uA lo, uB hi, uC speck (cast iron / bronze)
  void castMetal(vec2 uv) {
    float mottle = fbm(uv, vec2(4.0), 5);
    float sand = vnoise(uv, vec2(256.0)) * 0.6 + vnoise(uv, vec2(512.0)) * 0.4;
    float pit = smoothstep(0.78, 0.92, vnoise(uv, vec2(128.0)));
    col = mix(uA, uB, clamp(mottle * 1.2 - 0.15 + (sand - 0.5) * 0.25, 0.0, 1.0));
    col = mix(col, uC, smoothstep(0.7, 0.85, fbm(uv, vec2(8.0), 3)) * 0.35);
    col *= 1.0 - pit * 0.35;
    hgt = 0.5 + (sand - 0.5) * 0.45 - pit * 0.35;
    rgh = 0.7 + mottle * 0.3;
  }

  // --------------------------------------------------------------- enamels
  // uA lo, uB hi, uC stripe, uD accent
  void enamel(vec2 uv) {
    float cloud = fbm(uv, vec2(4.0), 4);
    col = mix(uA, uB, cloud);
    float peel = vnoise(uv, vec2(64.0)) * 0.6 + vnoise(uv, vec2(128.0)) * 0.4;
    hgt = 0.5 + (peel - 0.5) * 0.12;
    float v = uv.y;
    float s1 = step(abs(v - 0.83), 0.012) + step(abs(v - 0.17), 0.012);
    float s2 = step(abs(v - 0.805), 0.004) + step(abs(v - 0.195), 0.004);
    if (s1 > 0.0) { col = uC; hgt += 0.18; }
    else if (s2 > 0.0) { col = uD; hgt += 0.1; }
    float chip = smoothstep(0.74, 0.77, fbm(uv, vec2(8.0), 3));
    col = mix(col, vec3(0.17, 0.165, 0.17), chip);
    hgt -= chip * 0.3;
    rgh = 0.55 + chip * 0.45 + (1.0 - cloud) * 0.08;
  }

  void ceramic(vec2 uv) {
    vec3 glaze = vec3(0.965, 0.937, 0.875);
    vec3 glazeWarm = vec3(0.914, 0.863, 0.753);
    vec3 cobalt = vec3(0.086, 0.247, 0.502);
    vec3 cobaltDeep = vec3(0.047, 0.153, 0.353);
    vec3 gold = vec3(0.831, 0.604, 0.208);
    col = mix(glaze, glazeWarm, fbm(uv, vec2(4.0), 4) * 0.7);
    float pool = fbm(uv, vec2(16.0), 3);
    vec3 paint = mix(cobalt, cobaltDeep, clamp(pool * 1.3 - 0.2, 0.0, 1.0));
    float v = uv.y;
    float band = step(0.848, v) * step(v, 0.914) + step(0.086, v) * step(v, 0.152);
    col = mix(col, paint, band);
    col = mix(col, gold, step(abs(v - 0.823), 0.009) + step(abs(v - 0.177), 0.009));
    float cu = fract(uv.x * 8.0);
    float dd = abs(cu - 0.5) / 0.47 + abs(v - 0.5) / 0.242;
    col = mix(col, paint, step(abs(dd - 1.0), 0.05 + pool * 0.02));
    float rr = length(vec2((cu - 0.5) * 64.0, (v - 0.5) * 512.0));
    col = mix(col, gold, step(rr, 11.0));
    col = mix(col, paint, step(abs(rr - 19.0), 1.8));
    vec3 w = worley(uv, 16.0);
    float c = smoothstep(0.06, 0.0, w.y - w.x) * 0.42;
    col = mix(col, vec3(0.61, 0.52, 0.39), c);
    hgt = 0.5 - c * 0.25;
    rgh = 0.5 + c * 0.6 + vnoise(uv, vec2(32.0)) * 0.1;
  }

  // ------------------------------------------------------------------ wood
  // uA light, uB dark, uParam = plank count
  void wood(vec2 uv) {
    float planks = uParam;
    float pv = uv.y * planks;
    float pi = floor(pv);
    float lv = pv - pi;
    float off = rand1(pi * 7.0 + 3.0);
    float warp = fbm(vec2(fract(uv.x + off), uv.y), vec2(2.0, 8.0), 4);
    vec3 w = worley(uv, 4.0);
    float knot = step(w.z, 0.34) * smoothstep(0.22, 0.0, w.x);
    float t = uv.y * 22.0 + warp * 5.0 + off * 13.0 + knot * 3.0;
    float ring = fract(t);
    float late = smoothstep(0.62, 0.92, ring) * (1.0 - smoothstep(0.94, 1.0, ring));
    float fibre = vnoise(uv, vec2(8.0, 256.0)) * 0.5 + vnoise(uv, vec2(16.0, 512.0)) * 0.3 + vnoise(uv, vec2(32.0, 1024.0)) * 0.2;
    float pores = smoothstep(0.7, 0.9, vnoise(uv, vec2(64.0, 512.0))) * late;
    float tint = (rand1(pi * 13.0 + 1.0) - 0.5) * 0.18;
    col = mix(uA, uB, clamp(late * 0.75 + (fibre - 0.5) * 0.5 + 0.2 + tint, 0.0, 1.0));
    col = mix(col, uB * 0.8, knot * 0.65);
    col *= 1.0 - pores * 0.25;
    float wear = smoothstep(0.62, 0.8, fbm(uv, vec2(4.0), 4));
    col *= 1.0 + wear * 0.12;
    hgt = 0.55 - late * 0.18 + (fibre - 0.5) * 0.22 - knot * 0.1 - pores * 0.1;
    rgh = 0.82 + late * 0.12 - wear * 0.15;
    if (planks > 1.5) {
      float e = min(lv, 1.0 - lv) / planks;
      if (e < 0.0035) { col = vec3(0.12, 0.07, 0.03); hgt = 0.0; rgh = 1.0; }
      else { hgt *= smoothstep(0.0035, 0.012, e) * 0.4 + 0.6; }
    }
  }

  // ----------------------------------------------------------------- stone
  void marble(vec2 uv) {
    float f = fbm(uv, vec2(4.0), 5);
    col = mix(vec3(0.957, 0.941, 0.906), vec3(0.886, 0.863, 0.812), f * 0.9);
    float t = uv.x * 2.0 + uv.y * 2.0 + f * 3.4;
    float v1 = pow(1.0 - abs(sin(t * 3.14159265)), 14.0);
    float t2 = uv.x * 4.0 - uv.y * 2.0 + fbm(uv, vec2(4.0), 4) * 2.2;
    float v2 = pow(1.0 - abs(sin(t2 * 3.14159265)), 26.0);
    col = mix(col, vec3(0.498, 0.522, 0.565), v1 * 0.75);
    col = mix(col, vec3(0.722, 0.592, 0.353), v2 * 0.55);
    hgt = 0.5 - v1 * 0.06;
    rgh = 0.55 + v1 * 0.3;
  }

  void plaster(vec2 uv) {
    float blot = fbm(uv, vec2(4.0), 5);
    float trowel = vnoise(uv, vec2(8.0, 16.0)) * 0.6 + vnoise(uv, vec2(16.0, 32.0)) * 0.4;
    float sand = vnoise(uv, vec2(256.0)) * 0.6 + vnoise(uv, vec2(512.0)) * 0.4;
    col = mix(vec3(0.949, 0.886, 0.776), vec3(0.851, 0.749, 0.596), clamp(blot * 1.25 - 0.25 + (trowel - 0.5) * 0.3, 0.0, 1.0));
    col *= 0.97 + sand * 0.06;
    hgt = 0.55 + (trowel - 0.5) * 0.35 + (sand - 0.5) * 0.12;
    rgh = 0.92 + sand * 0.08;
    vec3 w = worley(uv, 8.0);
    float ck = smoothstep(0.022, 0.0, w.y - w.x) * smoothstep(0.62, 0.74, fbm(uv, vec2(4.0), 3));
    col = mix(col, vec3(0.55, 0.45, 0.33), ck * 0.5);
    hgt -= ck * 0.3;
    // Damp water stains running down
    float drip = smoothstep(0.62, 0.8, fbm(uv, vec2(16.0, 2.0), 3)) * smoothstep(0.5, 0.75, blot);
    col *= 1.0 - drip * 0.12;
    // Fallen stucco revealing terracotta brick
    float expo = smoothstep(0.29, 0.25, blot);
    if (expo > 0.0) {
      float row = floor(uv.y * 48.0);
      float bu = uv.x * 24.0 + mod(row, 2.0) * 0.5;
      float lu = fract(bu);
      float lv = uv.y * 48.0 - row;
      float isMortar = max(step(lu, 0.06), step(lv, 0.14));
      float bt = rand1(row * 31.0 + floor(bu));
      vec3 brick = mix(vec3(0.706, 0.384, 0.239), vec3(0.498, 0.239, 0.133), step(0.5, bt));
      brick *= 0.9 + sand * 0.2;
      vec3 bc = mix(brick, vec3(0.804, 0.733, 0.612), isMortar);
      col = mix(col, bc, expo);
      hgt = mix(hgt, mix(0.22, 0.05, isMortar), expo);
      rgh = mix(rgh, 1.0, expo);
      float lip = smoothstep(0.0, 0.25, expo) * smoothstep(1.0, 0.6, expo);
      col *= 1.0 - lip * 0.18;
    }
  }

  void stoneTile(vec2 uv) {
    vec2 t = uv * 4.0;
    vec2 ti = floor(t);
    vec2 l = t - ti;
    float id = ti.x + ti.y * 4.0;
    float tint = rand1(id * 17.0 + 5.0);
    float grain = fbm(uv, vec2(8.0), 5);
    float speck = vnoise(uv, vec2(512.0));
    col = mix(vec3(0.812, 0.749, 0.624), vec3(0.659, 0.592, 0.478), clamp(tint * 0.7 + (grain - 0.5) * 0.9, 0.0, 1.0));
    col *= 0.94 + speck * 0.12;
    float e = min(min(l.x, 1.0 - l.x), min(l.y, 1.0 - l.y)) + (vnoise(uv, vec2(64.0)) - 0.5) * 0.02;
    hgt = 0.35 + smoothstep(0.015, 0.07, e) * 0.5 + (grain - 0.5) * 0.18;
    rgh = 0.85 + speck * 0.15;
    if (e < 0.015) {
      col = vec3(0.435, 0.376, 0.302) * (0.85 + speck * 0.3);
      hgt = 0.08;
      rgh = 1.0;
    } else {
      float centre = smoothstep(0.08, 0.5, e);
      col *= 0.9 + centre * 0.12;
      rgh -= centre * 0.18;
      if (rand1(id * 3.0 + 11.0) > 0.6) {
        vec3 w = worley(uv, 8.0);
        float ck = smoothstep(0.025, 0.0, w.y - w.x);
        col *= 1.0 - ck * 0.45;
        hgt -= ck * 0.25;
      }
    }
  }

  void turntable(vec2 uv) {
    vec2 d = uv - 0.5;
    float r = length(d) * 2.0;
    float ang = atan(d.y, d.x);
    float lathe = vnoise(vec2(r * 0.7, 0.5), vec2(512.0, 1.0)) * 0.7 + vnoise(vec2(r * 0.7, 0.3), vec2(128.0, 1.0)) * 0.3;
    col = mix(vec3(0.361, 0.392, 0.439), vec3(0.663, 0.698, 0.741), clamp(0.75 - r * 0.35 + (lathe - 0.5) * 0.55, 0.0, 1.0));
    hgt = 0.5 + (lathe - 0.5) * 0.35;
    for (int k = 0; k < 3; k++) {
      float gr = 0.28 + float(k) * 0.3;
      float g = smoothstep(0.012, 0.0, abs(r - gr));
      col *= 1.0 - g * 0.45;
      hgt -= g * 0.4;
    }
    float sector = fract(ang / 6.2831853 * 8.0 + 8.0);
    float chan = smoothstep(0.03, 0.0, abs(sector - 0.5) * r) * smoothstep(0.12, 0.18, r) * smoothstep(0.92, 0.86, r);
    col *= 1.0 - chan * 0.5;
    hgt -= chan * 0.45;
    vec3 w = worley(uv, 8.0);
    float ring = smoothstep(0.05, 0.0, abs(w.x - 0.22)) * step(0.5, w.z) * 0.5;
    col = mix(col, vec3(0.788, 0.761, 0.678), ring * 0.35);
    rgh = 0.75 + ring * 0.5 + (1.0 - lathe) * 0.1;
  }

  void rubber(vec2 uv) {
    float by = floor(uv.y * 18.0);
    float bu = uv.x * 12.0 + mod(by, 2.0) * 0.43;
    float lu = fract(bu);
    float lv = uv.y * 18.0 - by;
    float block = step(0.12, lu) * step(lu, 0.88) * step(0.18, lv) * step(lv, 0.82);
    float grit = vnoise(uv, vec2(256.0));
    col = mix(vec3(0.071, 0.078, 0.094), vec3(0.145, 0.161, 0.184), block) * (0.9 + grit * 0.2);
    hgt = mix(0.12, 0.75 + grit * 0.08, block);
    rgh = 0.85 + grit * 0.15;
  }

  void glass(vec2 uv) {
    float smudge = fbm(uv, vec2(4.0), 4);
    col = mix(vec3(0.902, 0.965, 0.984), vec3(0.965, 0.988, 1.0), smudge);
    rgh = 0.35 + smoothstep(0.55, 0.8, smudge) * 0.6;
  }

  vec3 toLinear(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }

  void main() {
    vec2 uv = vUv;
    if (uKind == 0) metal(uv);
    else if (uKind == 1) castMetal(uv);
    else if (uKind == 2) enamel(uv);
    else if (uKind == 3) ceramic(uv);
    else if (uKind == 4) wood(uv);
    else if (uKind == 5) marble(uv);
    else if (uKind == 6) plaster(uv);
    else if (uKind == 7) stoneTile(uv);
    else if (uKind == 8) turntable(uv);
    else if (uKind == 9) rubber(uv);
    else glass(uv);

    if (uChannel == 0) gl_FragColor = vec4(toLinear(col), 1.0);
    else if (uChannel == 1) gl_FragColor = vec4(vec3(clamp(hgt, 0.0, 1.0)), 1.0);
    else gl_FragColor = vec4(vec3(clamp(rgh, 0.0, 1.0)), 1.0);
  }
`;

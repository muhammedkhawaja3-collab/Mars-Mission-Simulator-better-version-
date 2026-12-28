// Star-shaped rocks from a signed distance recipe, and height-field tools for ground tiles.
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define F static inline
typedef struct {
  float x, y, z;
} V;
F V v(float x, float y, float z) {
  V a = {x, y, z};
  return a;
}
F V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
F V sub(V a, V b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
F V mul(V a, float k) { return v(a.x * k, a.y * k, a.z * k); }
F float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
F float len(V a) { return sqrtf(dot(a, a)); }
F V nrm(V a) { return mul(a, 1.f / fmaxf(len(a), 1e-9f)); }
F V cross(V a, V b) {
  return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
F uint32_t h3(int x, int y, int z, uint32_t s) {
  uint32_t h = s + (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)z * 2147483629u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  h *= 2246822519u;
  return h ^ (h >> 13);
}
F float r01(uint32_t h) { return (h & 0xffffff) / 16777215.f; }
F float grad(uint32_t h, float x, float y, float z) {
  h &= 15;
  float u = h < 8 ? x : y, w = h < 4 ? y : (h == 12 || h == 14 ? x : z);
  return ((h & 1) ? -u : u) + ((h & 2) ? -w : w);
}
F float fade(float t) { return t * t * t * (t * (t * 6 - 15) + 10); }
F float mixf(float a, float b, float t) { return a + (b - a) * t; }
F float noise(V p, uint32_t s) {
  int X = (int)floorf(p.x), Y = (int)floorf(p.y), Z = (int)floorf(p.z);
  float x = p.x - X, y = p.y - Y, z = p.z - Z, a = fade(x), b = fade(y), c = fade(z);
  float q[2][2][2];
  for (int i = 0; i < 2; i++)
    for (int j = 0; j < 2; j++)
      for (int k = 0; k < 2; k++)
        q[i][j][k] = grad(h3(X + i, Y + j, Z + k, s), x - i, y - j, z - k);
  return mixf(mixf(mixf(q[0][0][0], q[1][0][0], a), mixf(q[0][1][0], q[1][1][0], a), b),
              mixf(mixf(q[0][0][1], q[1][0][1], a), mixf(q[0][1][1], q[1][1][1], a), b), c);
}
F float fbm(V p, int o, float g, uint32_t s) {
  float a = 1, r = 0, t = 0;
  for (int i = 0; i < o; i++) {
    r += a * noise(p, s + i * 7919u);
    t += a;
    a *= g;
    p = add(mul(p, 2.03f), v(3.1f, 1.7f, 5.3f));
  }
  return r / t;
}
F float smax(float a, float b, float k) {
  float h = fmaxf(k - fabsf(a - b), 0) / k;
  return fmaxf(a, b) + h * h * k * .25f;
}
F float ss(float a, float b, float x) {
  float t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
// spherical pits: how deep a point lies in the nearest pit (0 none)
F float pits(V p, float freq, float dens, uint32_t s) {
  V q = mul(p, freq);
  int X = (int)floorf(q.x), Y = (int)floorf(q.y), Z = (int)floorf(q.z);
  float best = 0;
  for (int i = -1; i < 2; i++)
    for (int j = -1; j < 2; j++)
      for (int k = -1; k < 2; k++) {
        uint32_t h = h3(X + i, Y + j, Z + k, s);
        if (r01(h) > dens)
          continue;
        float r = .18f + .30f * r01(h * 2654435761u);
        V c = v(X + i + .5f + .5f * (r01(h * 7u + 11) - .5f),
                Y + j + .5f + .5f * (r01(h * 13u + 5) - .5f),
                Z + k + .5f + .5f * (r01(h * 29u + 3) - .5f));
        float d = len(sub(q, c)) / r;
        if (d < 1) {
          float e = (1 - d * d) * r;
          if (e > best)
            best = e;
        }
      }
  return best / freq;
}
typedef struct {
  int planes;
  float pl[32][4];
  int balls;
  float ball[24][4];
  float k, warp, strata, sfreq, pit, pfreq, pdens, flute, rough, fine;
  float bed[3], wind[3];
  float sx, sy, sz;
  uint32_t seed;
} R;
float rock_sdf(const R *r, V p0) {
  V w = v(noise(mul(p0, 2.1f), r->seed + 1), noise(mul(p0, 2.1f), r->seed + 2),
          noise(mul(p0, 2.1f), r->seed + 3));
  V p = add(p0, mul(w, r->warp));
  float d = -9;
  for (int i = 0; i < r->planes; i++) {
    float e = p.x * r->pl[i][0] + p.y * r->pl[i][1] + p.z * r->pl[i][2] - r->pl[i][3];
    d = i ? smax(d, e, r->k) : e;
  }
  for (int i = 0; i < r->balls; i++) {
    float e = r->ball[i][3] - len(sub(p, v(r->ball[i][0], r->ball[i][1], r->ball[i][2])));
    d = smax(d, e, r->k * .6f);
  }
  V b = v(r->bed[0], r->bed[1], r->bed[2]);
  float s = dot(b, p0) * r->sfreq + .55f * noise(mul(p0, 2.7f), r->seed + 9) +
            .15f * noise(mul(p0, 9.f), r->seed + 10);
  float f = s - floorf(s);
  uint32_t id = h3((int)floorf(s), 3, 7, r->seed + 12);
  float ledge = (r01(id) - .35f) * ss(0, .12f, f) * ss(1, .80f, f);
  d -= r->strata * ledge;
  V wd = v(r->wind[0], r->wind[1], r->wind[2]);
  float along = dot(p0, wd);
  V q = sub(p0, mul(wd, along * .82f));
  d -= r->flute * noise(mul(q, 8.5f), r->seed + 21);
  d -= r->rough * fbm(mul(p0, 4.2f), 6, .52f, r->seed + 31);
  d -= r->fine * fbm(mul(p0, 31.f), 3, .6f, r->seed + 41);
  d += r->pit * pits(p0, r->pfreq, r->pdens, r->seed + 51) +
       r->pit * .6f * pits(p0, r->pfreq * 2.7f, r->pdens * .8f, r->seed + 52);
  return d;
}
F V octdir(float u, float w) {
  float x = u * 2 - 1, y = w * 2 - 1, z = 1 - fabsf(x) - fabsf(y);
  if (z < 0) {
    float a = (1 - fabsf(y)) * (x < 0 ? -1 : 1), b = (1 - fabsf(x)) * (y < 0 ? -1 : 1);
    x = a;
    y = b;
  }
  return nrm(v(x, y, z));
}
// surface point for each sample of an n×n octahedral grid. corner=1: samples on the grid lines
// (mesh); 0: texel centres.
void rock_grid(const R *r, int n, int corner, int y0, int y1, float *out) {
  for (int j = y0; j < y1; j++)
    for (int i = 0; i < n; i++) {
      float u = corner ? i / (float)(n - 1) : (i + .5f) / n,
            w = corner ? j / (float)(n - 1) : (j + .5f) / n;
      V d = octdir(u, w);
      d = v(d.x, d.y, d.z);
      float t = 1.25f;
      for (int k = 0; k < 90; k++) {
        float e = rock_sdf(r, mul(d, t));
        if (e < .0004f)
          break;
        t -= fminf(e * .62f, .12f);
        if (t < .06f) {
          t = .06f;
          break;
        }
      }
      float *o = out + 3 * (j * n + i);
      o[0] = d.x * t * r->sx;
      o[1] = d.y * t * r->sy;
      o[2] = d.z * t * r->sz;
    }
}
void rock_dir(int n, float *out) {
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) {
      V d = octdir((i + .5f) / n, (j + .5f) / n);
      float *o = out + 3 * (j * n + i);
      o[0] = d.x;
      o[1] = d.y;
      o[2] = d.z;
    }
}
void fbm3(const float *p, int n, int o, float g, uint32_t s, float f, float *out) {
  for (int i = 0; i < n; i++)
    out[i] = fbm(mul(v(p[3 * i], p[3 * i + 1], p[3 * i + 2]), f), o, g, s);
}
// ---------------------------------------------------------------- height fields that wrap around
F int wrap(int a, int n) {
  a %= n;
  return a < 0 ? a + n : a;
}
F uint32_t h2(int x, int y, uint32_t s) { return h3(x, y, 17, s); }
// tiling gradient noise: c cells across the tile
F float tn(float x, float y, int c, uint32_t s) {
  int X = (int)floorf(x), Y = (int)floorf(y);
  float fx = x - X, fy = y - Y, a = fade(fx), b = fade(fy);
  float g[2][2];
  for (int i = 0; i < 2; i++)
    for (int j = 0; j < 2; j++) {
      float t = r01(h2(wrap(X + i, c), wrap(Y + j, c), s)) * 6.2831853f;
      g[i][j] = cosf(t) * (fx - i) + sinf(t) * (fy - j);
    }
  return 1.4f * mixf(mixf(g[0][0], g[1][0], a), mixf(g[0][1], g[1][1], a), b);
}
void tile_fbm(int n, int cells, int oct, float gain, uint32_t s, float *out) {
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) {
      float a = 1, r = 0, t = 0;
      int c = cells;
      for (int o = 0; o < oct; o++) {
        r += a * tn(i * (float)c / n, j * (float)c / n, c, s + o * 131u);
        t += a;
        a *= gain;
        c *= 2;
      }
      out[j * n + i] = r / t;
    }
}
// drops one stone (triangle mesh, already turned and scaled, in tile pixels; z in metres) onto the
// field
void drop(int n, float *H, int32_t *I, float *Nz, const float *P, const int *T, int nt, float cx,
          float cy, float z0, int id) {
  for (int t = 0; t < nt; t++) {
    const float *a = P + 3 * T[3 * t], *b = P + 3 * T[3 * t + 1], *c = P + 3 * T[3 * t + 2];
    float x0 = a[0] + cx, y0 = a[1] + cy, x1 = b[0] + cx, y1 = b[1] + cy, x2 = c[0] + cx,
          y2 = c[1] + cy;
    float ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (ar <= 1e-6f)
      continue;
    int ix0 = (int)ceilf(fminf(x0, fminf(x1, x2)) - .5f),
        ix1 = (int)floorf(fmaxf(x0, fmaxf(x1, x2)) - .5f),
        iy0 = (int)ceilf(fminf(y0, fminf(y1, y2)) - .5f),
        iy1 = (int)floorf(fmaxf(y0, fmaxf(y1, y2)) - .5f);
    for (int y = iy0; y <= iy1; y++)
      for (int x = ix0; x <= ix1; x++) {
        float px = x + .5f, py = y + .5f;
        float w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / ar,
              w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / ar, w2 = 1 - w0 - w1;
        if (w0 < -1e-4f || w1 < -1e-4f || w2 < -1e-4f)
          continue;
        float z = z0 + w0 * a[2] + w1 * b[2] + w2 * c[2];
        int k = wrap(y, n) * n + wrap(x, n);
        if (z > H[k]) {
          H[k] = z;
          I[k] = id;
        }
      }
  }
}
float level(int n, const float *H, float cx, float cy, float r) {
  float s = 0;
  int c = 0;
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
      int k = wrap((int)(cy + j * r * .35f), n) * n + wrap((int)(cx + i * r * .35f), n);
      s += H[k];
      c++;
    }
  return s / c;
}
// how open the sky is above each point: horizons in `dirs` directions, step grows outwards. px:
// metres per sample.
void sky(int n, const float *H, float px, int dirs, int steps, float reach, float *out, int y0,
         int y1) {
  for (int j = y0; j < y1; j++)
    for (int i = 0; i < n; i++) {
      float h = H[j * n + i], s = 0;
      float o = r01(h2(i & 3, j & 3, 5)) * 6.2831853f / dirs;
      for (int d = 0; d < dirs; d++) {
        float t = o + d * 6.2831853f / dirs, c = cosf(t), q = sinf(t), m = 0, l = 1.2f;
        float g = powf(reach / px / 1.2f, 1.f / (steps - 1));
        for (int k = 0; k < steps; k++) {
          int x = wrap(i + (int)lrintf(c * l), n), y = wrap(j + (int)lrintf(q * l), n);
          float e = (H[y * n + x] - h) / (l * px);
          if (e > m)
            m = e;
          l *= g;
        }
        s += 1.f / (1 + m * m);
      }
      out[j * n + i] = s / dirs;
    }
}
// wind ripples (Nishimori & Ouchi 1993): grains hop further from crests than from troughs, then
// roll downhill
F uint32_t xs(uint32_t *s) {
  uint32_t x = *s;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  *s = x;
  return (x * 2685821657u) >> 7;
}
void ripples(int n, float *H, int rounds, float q, float L0, float b, float D, uint32_t seed) {
  float *G = malloc(n * n * 4);
  uint32_t s = seed * 7919u + 1u;
  for (int r = 0; r < rounds; r++) {
    for (int k = 0; k < n * n; k++) {
      int i = xs(&s) % n, j = xs(&s) % n, a = j * n + i;
      float hop = L0 + b * H[a];
      if (hop < 1)
        hop = 1;
      hop *= .8f + .4f * ((xs(&s) & 0xffff) / 65535.f);
      int jj = wrap(j + (int)floorf(((xs(&s) & 0xffff) / 65535.f - .5f) * hop * .35f + .5f), n);
      int t = jj * n + wrap(i + (int)(hop + .5f), n);
      H[a] -= q;
      H[t] += q;
    }
    for (int j = 0; j < n; j++)
      for (int i = 0; i < n; i++) {
        int a = j * n + i;
        float nn = H[wrap(j - 1, n) * n + i] + H[wrap(j + 1, n) * n + i] +
                   H[j * n + wrap(i - 1, n)] + H[j * n + wrap(i + 1, n)],
              dd = H[wrap(j - 1, n) * n + wrap(i - 1, n)] + H[wrap(j - 1, n) * n + wrap(i + 1, n)] +
                   H[wrap(j + 1, n) * n + wrap(i - 1, n)] + H[wrap(j + 1, n) * n + wrap(i + 1, n)];
        G[a] = H[a] + D * (nn / 6 + dd / 12 - H[a]);
      }
    memcpy(H, G, n * n * 4);
  }
  free(G);
}

// Periodic sheet of film or cloth that is a little too big for the frame it is pinned to: it
// buckles into real wrinkles.
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef struct {
  float x, y, z;
} V;
static inline float rnd(unsigned *s) {
  *s = *s * 1664525u + 1013904223u;
  return (*s >> 8) / 16777216.f;
}
// p: n*n*3 offsets from the flat grid (in units of the spacing), pin: n*n mask (0 free,1 fixed,2
// may not rise), ex: n*n excess length
void relax(float *p, const unsigned char *pin, const float *ex, int n, int its, float push,
           float bend, float floorz, unsigned seed) {
  static const int D[8][2] = {{1, 0}, {0, 1}, {1, 1}, {1, -1}, {2, 0}, {0, 2}, {4, 0}, {0, 4}};
  const float R[8] = {1, 1, 1.41421356f, 1.41421356f, 2, 2, 4, 4};
  float K[8] = {.5f, .5f, .35f, .35f, bend, bend, bend * .6f, bend * .6f};
  V *q = (V *)p;
  int m = n - 1;
  for (int it = 0; it < its; it++) {
    float amp = .02f * (1.f - (float)it / its);
    for (int j0 = 0; j0 < n; j0++) {
      int j = (it & 1) ? n - 1 - j0 : j0;
      for (int i0 = 0; i0 < n; i0++) {
        int i = (it & 2) ? n - 1 - i0 : i0;
        int a = j * n + i;
        V *A = q + a;
        if (pin[a] != 1) {
          A->z += push + (rnd(&seed) - .5f) * amp;
          if (A->z < floorz)
            A->z = floorz;
          if (pin[a] == 2 && A->z > .35f)
            A->z = .35f;
        }
        for (int k = 0; k < 8; k++) {
          int b = ((j + D[k][1]) & m) * n + ((i + D[k][0]) & m);
          V *B = q + b;
          float dx = B->x - A->x + D[k][0], dy = B->y - A->y + D[k][1], dz = B->z - A->z;
          float L = sqrtf(dx * dx + dy * dy + dz * dz) + 1e-9f,
                r = R[k] * (1.f + .5f * (ex[a] + ex[b]));
          if (k > 3 && L > r)
            continue;
          float s = (L - r) / L * K[k];
          int fa = pin[a] != 1, fb = pin[b] != 1;
          if (!fa && !fb)
            continue;
          s *= (fa && fb) ? .5f : 1.f;
          if (k < 4) {
          }
          if (fa) {
            A->x += dx * s;
            A->y += dy * s;
            A->z += dz * s;
          }
          if (fb) {
            B->x -= dx * s;
            B->y -= dy * s;
            B->z -= dz * s;
          }
        }
      }
    }
  }
}

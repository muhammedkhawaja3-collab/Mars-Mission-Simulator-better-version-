// Ambient occlusion by casting rays against a triangle mesh (median-split BVH).
#include <float.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef struct {
  float lo[3], hi[3];
  int left, n, first;
} Node;
static float *V;
static int *T, *ord, nn;
static Node *N;
static float *C;
static int ax;
static int cmp(const void *a, const void *b) {
  float x = C[*(int *)a * 3 + ax], y = C[*(int *)b * 3 + ax];
  return (x > y) - (x < y);
}
static int build(int first, int n) {
  int me = nn++;
  Node *o = &N[me];
  for (int k = 0; k < 3; k++) {
    o->lo[k] = FLT_MAX;
    o->hi[k] = -FLT_MAX;
  }
  for (int i = first; i < first + n; i++)
    for (int c = 0; c < 3; c++)
      for (int k = 0; k < 3; k++) {
        float v = V[T[ord[i] * 3 + c] * 3 + k];
        if (v < o->lo[k])
          o->lo[k] = v;
        if (v > o->hi[k])
          o->hi[k] = v;
      }
  o->first = first;
  o->n = n;
  o->left = -1;
  if (n <= 4)
    return me;
  float e[3];
  for (int k = 0; k < 3; k++)
    e[k] = o->hi[k] - o->lo[k];
  ax = e[0] > e[1] ? (e[0] > e[2] ? 0 : 2) : (e[1] > e[2] ? 1 : 2);
  qsort(ord + first, n, sizeof(int), cmp);
  int h = n / 2;
  int l = build(first, h);
  build(first + h, n - h);
  N[me].left = l;
  N[me].n = 0;
  return me;
}
static int *R;
static float cast(const float *o, const float *d, float tmax) {
  float inv[3] = {1 / d[0], 1 / d[1], 1 / d[2]};
  int st[128], sp = 0;
  st[sp++] = 0;
  float best = tmax;
  while (sp) {
    int i = st[--sp];
    Node *n = &N[i];
    float t0 = 0, t1 = best;
    for (int k = 0; k < 3; k++) {
      float a = (n->lo[k] - o[k]) * inv[k], b = (n->hi[k] - o[k]) * inv[k];
      if (a > b) {
        float q = a;
        a = b;
        b = q;
      }
      if (a > t0)
        t0 = a;
      if (b < t1)
        t1 = b;
    }
    if (t0 > t1)
      continue;
    if (n->left >= 0) {
      st[sp++] = n->left;
      st[sp++] = R[i];
      continue;
    }
    for (int j = n->first; j < n->first + n->n; j++) {
      int *t = &T[ord[j] * 3];
      float *A = V + t[0] * 3, *B = V + t[1] * 3, *D = V + t[2] * 3;
      float e1[3], e2[3], p[3], q[3], s[3];
      for (int k = 0; k < 3; k++) {
        e1[k] = B[k] - A[k];
        e2[k] = D[k] - A[k];
        s[k] = o[k] - A[k];
      }
      p[0] = d[1] * e2[2] - d[2] * e2[1];
      p[1] = d[2] * e2[0] - d[0] * e2[2];
      p[2] = d[0] * e2[1] - d[1] * e2[0];
      float det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (fabsf(det) < 1e-14f)
        continue;
      float id = 1 / det;
      float u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * id;
      if (u < 0 || u > 1)
        continue;
      q[0] = s[1] * e1[2] - s[2] * e1[1];
      q[1] = s[2] * e1[0] - s[0] * e1[2];
      q[2] = s[0] * e1[1] - s[1] * e1[0];
      float v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * id;
      if (v < 0 || u + v > 1)
        continue;
      float w = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * id;
      if (w > 1e-5f && w < best)
        best = w;
    }
  }
  return best;
}
void bake(float *v, int nv, int *t, int nt, float *p, float *nrm, int np, int rays, float reach,
          float bias, float *out) {
  V = v;
  T = t;
  ord = malloc(nt * 4);
  C = malloc(nt * 12);
  for (int i = 0; i < nt; i++) {
    ord[i] = i;
    for (int k = 0; k < 3; k++)
      C[i * 3 + k] = (v[t[i * 3] * 3 + k] + v[t[i * 3 + 1] * 3 + k] + v[t[i * 3 + 2] * 3 + k]) / 3;
  }
  N = malloc(sizeof(Node) * (2 * nt + 4));
  nn = 0;
  build(0, nt);
  R = malloc(4 * (nn + 1));
  for (int i = 0; i < nn; i++)
    R[i] = -1;
  // right child index: walk subtree sizes
  int *sz = malloc(4 * nn);
  for (int i = nn - 1; i >= 0; i--) {
    if (N[i].left < 0)
      sz[i] = 1;
    else {
      int l = N[i].left;
      R[i] = l + sz[l];
      sz[i] = 1 + sz[l] + sz[R[i]];
    }
  }
#pragma omp parallel for schedule(dynamic, 256)
  for (int i = 0; i < np; i++) {
    float n[3] = {nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]};
    float l = sqrtf(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    if (l < 1e-6f) {
      out[i] = 1;
      continue;
    }
    for (int k = 0; k < 3; k++)
      n[k] /= l;
    float a[3] = {fabsf(n[0]) < .8f, fabsf(n[0]) >= .8f, 0};
    float tx[3] = {n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]};
    l = sqrtf(tx[0] * tx[0] + tx[1] * tx[1] + tx[2] * tx[2]);
    for (int k = 0; k < 3; k++)
      tx[k] /= l;
    float ty[3] = {n[1] * tx[2] - n[2] * tx[1], n[2] * tx[0] - n[0] * tx[2],
                   n[0] * tx[1] - n[1] * tx[0]};
    float o[3];
    for (int k = 0; k < 3; k++)
      o[k] = p[i * 3 + k] + n[k] * bias;
    float sum = 0;
    float spin = fmodf(i * .61803398875f, 1.f) * 6.2831853f;
    for (int r = 0; r < rays; r++) {
      float u = (r + .5f) / rays, ph = r * 2.39996323f + spin, s = sqrtf(u), c = sqrtf(1 - u);
      float d[3];
      for (int k = 0; k < 3; k++)
        d[k] = tx[k] * s * cosf(ph) + ty[k] * s * sinf(ph) + n[k] * c;
      float w = cast(o, d, reach);
      sum += w >= reach ? 1 : (w / reach) * (w / reach) * .5f + .5f * (w / reach) * 0;
    }
    out[i] = sum / rays;
  }
  free(ord);
  free(C);
  free(N);
  free(R);
  free(sz);
}

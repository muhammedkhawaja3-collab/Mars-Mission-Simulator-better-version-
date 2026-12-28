// Draws triangles in texture space, interpolating k values per vertex. Later triangles win only
// where nothing was drawn.
#include <math.h>
void raster(const float *uv, const float *att, int k, const int *t, int nt, int w, int h,
            float *out, unsigned char *mask, int *tri) {
  for (int i = 0; i < nt; i++) {
    const int *q = t + i * 3;
    double x[3], y[3];
    for (int c = 0; c < 3; c++) {
      x[c] = uv[q[c] * 2] * w - .5;
      y[c] = uv[q[c] * 2 + 1] * h - .5;
    }
    double d = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (fabs(d) < 1e-9)
      continue;
    int x0 = floor(fmin(x[0], fmin(x[1], x[2]))), x1 = ceil(fmax(x[0], fmax(x[1], x[2]))),
        y0 = floor(fmin(y[0], fmin(y[1], y[2]))), y1 = ceil(fmax(y[0], fmax(y[1], y[2])));
    if (x0 < 0)
      x0 = 0;
    if (y0 < 0)
      y0 = 0;
    if (x1 >= w)
      x1 = w - 1;
    if (y1 >= h)
      y1 = h - 1;
    for (int j = y0; j <= y1; j++)
      for (int s = x0; s <= x1; s++) {
        double a = ((x[1] - s) * (y[2] - j) - (x[2] - s) * (y[1] - j)) / d,
               b = ((x[2] - s) * (y[0] - j) - (x[0] - s) * (y[2] - j)) / d, c = 1 - a - b;
        double e = -.02;
        if (a < e || b < e || c < e)
          continue;
        int o = j * w + s;
        if (mask[o])
          continue;
        mask[o] = 1;
        tri[o] = i;
        for (int m = 0; m < k; m++)
          out[o * k + m] = a * att[q[0] * k + m] + b * att[q[1] * k + m] + c * att[q[2] * k + m];
      }
  }
}

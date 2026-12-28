#!/bin/sh
# Compiles the four small C helpers next to their Python wrappers.
set -e
cd "$(dirname "$0")"
F="-O3 -march=native -ffast-math -shared -fPIC -fopenmp"
gcc $F common/ao.c -o common/libao.so -lm
gcc $F common/raster.c -o common/libraster.so -lm
gcc $F rock/rock.c -o rock/librock.so -lm
gcc $F cloth/cloth.c -o cloth/libcloth.so -lm

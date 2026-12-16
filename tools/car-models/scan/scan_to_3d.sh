#!/bin/bash
# Scan prototype: photo in, studio .glb out.  usage: scan_to_3d.sh photo.jpg <name> [right|left|none]
set -e
H=/home/arij/car-models; P=$1; N=$2; SIDE=${3:-none}; D=$H/out/scan/$N; mkdir -p $D
t0=$(date +%s)
HF_TOKEN_PATH=$H/.hf-token HF_HOME=$H/cache/hf PYTHONPATH=$H/t2/TRELLIS.2 $H/env/bin/python -u -I $H/local/scan_cut.py $P $D/cutout.png
t1=$(date +%s)
IMG=$D/cutout.png TAG=scan-$N T2_REMESH_RES=640 $H/moddiy/tools/car-models/gen_pc.sh 1024 $D/raw.glb
grep -E "^exit=|done:" $H/out/gen-scan-$N.log
t2=$(date +%s)
$H/env-flux/bin/python -I $H/local/split_parts_t2.py $D/raw.glb $D/studio.glb 4.2 $SIDE | tail -3
$H/env-flux/bin/python -I $H/local/preview_scene.py $D/studio.glb $D/studio.png
$H/env/bin/python -I $H/local/preview.py $D/raw.glb $D/raw.png
echo "times: cut $((t1-t0))s, 3D $((t2-t1))s, parts $(( $(date +%s)-t2 ))s"

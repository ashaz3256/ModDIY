#!/bin/bash
# Environment for run_t2_pc.py on a local Linux PC (paths assume /home/arij/car-models; see README "Local PC").
# T2_REMESH_RES=640 is needed for 1024 on a 12 GB GPU.
# usage: gen.sh <512|1024> <out.glb>   (run from /home/arij/car-models)
H=/home/arij/car-models
export T2_RES=$1 HF_TOKEN_PATH=$H/.hf-token HF_HOME=$H/cache/hf PYTHONPATH=$H/t2/TRELLIS.2 PYTHONUNBUFFERED=1 \
  OPENCV_IO_ENABLE_OPENEXR=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True \
  ATTN_BACKEND=xformers SPARSE_ATTN_BACKEND=xformers SPARSE_CONV_BACKEND=flex_gemm \
  CUDA_HOME=$H/env LD_LIBRARY_PATH=$H/env/lib:$LD_LIBRARY_PATH TMPDIR=$H/cache/tmp
unset PYTHONPATH_EXTRA
tag=${TAG:-$1}; log=$H/out/gen-$tag.log; smi=$H/out/gpu-$tag.csv
nvidia-smi --query-gpu=timestamp,memory.used,utilization.gpu --format=csv,noheader,nounits -l 2 > $smi &
SMI=$!
D=$(dirname "$(readlink -f "$0")"); cd $H/t2/TRELLIS.2
/usr/bin/time -v $H/env/bin/python -u $D/run_t2_pc.py ${IMG:-$H/moddiy/tools/car-models/hatch-reference.jpg} $2 ${SEED:-1} 600000 2048 > $log 2>&1
rc=$?
kill $SMI
echo "exit=$rc peak_gpu_MiB=$(cut -d, -f2 $smi | sort -n | tail -1)" >> $log

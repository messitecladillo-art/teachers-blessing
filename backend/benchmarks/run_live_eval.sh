#!/usr/bin/env bash
# 在项目根目录或任意位置运行；仅从环境变量读取配置，绝不打印密钥。
set -euo pipefail
bench_dir="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
# 可显式选择已安装项目依赖的Python虚拟环境，不调用系统默认别名。
eval_python="${EDUFORGE_EVAL_PYTHON:-python3}"
missing=()
for name in EVAL_GENERAL_BASE_URL EVAL_GENERAL_API_KEY EVAL_GENERAL_MODEL EVAL_OMNIEDU_BASE_URL EVAL_OMNIEDU_API_KEY EVAL_OMNIEDU_MODEL; do
  if [[ -z "${!name:-}" ]]; then missing+=("$name"); fi
done
if (( ${#missing[@]} )); then
  printf '在线评测尚未开始。请先在本机环境中设置以下变量（不会回显其值）：\n' >&2
  printf '  %s\n' "${missing[@]}" >&2
  exit 2
fi
if ! command -v "$eval_python" >/dev/null 2>&1; then
  printf '找不到Python；请设置EDUFORGE_EVAL_PYTHON为项目虚拟环境的Python路径。\n' >&2
  exit 2
fi
printf '先执行每套数据集2条的小样本冒烟，失败时保留检查点并停止。\n'
"$eval_python" "$bench_dir/eval_harness.py" --mode live --limit 2 --concurrency 2 --resume
printf '冒烟通过，开始74条样本×三组系统的全量实跑。\n'
"$eval_python" "$bench_dir/eval_harness.py" --mode live --concurrency 4 --resume
printf '在线实跑完成。刷新基准台即可读取真实报告；若有待复核结果，请查逐题记录。\n'

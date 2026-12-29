#!/bin/sh
# 修改頁面文字後，重新產生只含所需字元的粉圓字型（需 pip install fonttools brotli）
# 用法：tools/subset-font.sh Huninn-Regular.ttf（字型來源：github.com/google/fonts 的 ofl/huninn）
set -e
cd "$(dirname "$0")/../public"
cat index.html admin.html js/*.js > /tmp/huninn-text.txt
printf '0123456789' >> /tmp/huninn-text.txt
pyftsubset "$1" --text-file=/tmp/huninn-text.txt --flavor=woff2 --output-file=assets/huninn-subset.woff2

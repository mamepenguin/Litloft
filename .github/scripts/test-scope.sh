#!/usr/bin/env bash
set -uo pipefail

backend_unreachable=1
addon_backends_unreachable=1
any=0

while IFS= read -r path || [ -n "$path" ]; do
  any=1
  case "$path" in
    frontend/*|docs/*|mcp-server/*|ios/*)
      ;;
    addons/intelligence|addons/intelligence/*|addons/knowledge|addons/knowledge/*)
      ;;
    addons|addons/*)
      addon_backends_unreachable=0
      ;;
    *)
      backend_unreachable=0
      addon_backends_unreachable=0
      ;;
  esac
done

if [ "$any" -eq 0 ]; then
  backend=run
  addon_backends=run
else
  if [ "$backend_unreachable" -eq 1 ]; then backend=skip; else backend=run; fi
  if [ "$addon_backends_unreachable" -eq 1 ]; then addon_backends=skip; else addon_backends=run; fi
fi

echo "backend=$backend"
echo "addon_backends=$addon_backends"

#!/usr/bin/env bash
set -eu

if [ "${1:-}" = "--version" ]; then
  echo "openspec 2.2.0"
  exit 0
fi

mode="${OPENSPEC_FAKE_MODE:-success}"
if [ "${1:-}" = "init" ]; then
  case "$mode" in
    success)
      mkdir -p openspec .agents/skills/openspec-demo
      printf 'schema: 1\n' > openspec/config.yaml
      printf '# fake OpenSpec skill\n' > .agents/skills/openspec-demo/SKILL.md
      echo "initialized with $*"
      exit 0
      ;;
    fail)
      echo "simulated openspec failure" >&2
      exit 3
      ;;
    hang)
      exec sleep 30
      ;;
    *)
      echo "unknown fake mode: $mode" >&2
      exit 2
      ;;
  esac
fi

echo "unknown arguments: $*" >&2
exit 2

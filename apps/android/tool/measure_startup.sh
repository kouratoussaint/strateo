#!/usr/bin/env bash
# Démarrage à froid mesuré sur un appareil ou un émulateur (ADR-0052, objectif < 3 s).
# Usage : measure_startup.sh chemin/app-release.apk [nombre de lancements]
# « TotalTime » : première image de la fenêtre (écran de lancement) ; « Fully drawn » : première image de Stratéo,
# signalée par l'application (reportFullyDrawn). Le premier lancement (installation, compilation) est écarté.
set -euo pipefail
apk="$1"
runs="${2:-5}"
pkg=com.strateo.app
act="$pkg/.MainActivity"

to_ms() {
  if [[ "$1" =~ \+([0-9]+)s([0-9]+)ms ]]; then echo $((BASH_REMATCH[1] * 1000 + 10#${BASH_REMATCH[2]}))
  elif [[ "$1" =~ \+([0-9]+)ms ]]; then echo $((10#${BASH_REMATCH[1]}))
  else echo ""; fi
}

median() { printf '%s\n' "$@" | sort -n | awk '{a[NR]=$1} END {print a[int((NR + 1) / 2)]}'; }

adb install -r "$apk" > /dev/null
adb shell am start -W -n "$act" > /dev/null
sleep 10
total=()
drawn=()
for i in $(seq 1 "$runs"); do
  adb shell am force-stop "$pkg"
  sleep 3
  adb logcat -c
  t=$(adb shell am start -W -n "$act" | tr -d '\r' | awk -F': ' '/TotalTime/ {print $2}')
  d=""
  for _ in $(seq 1 30); do
    line=$(adb logcat -d | tr -d '\r' | grep -m1 "Fully drawn $act" || true)
    if [ -n "$line" ]; then d=$(to_ms "$line"); break; fi
    sleep 1
  done
  echo "Lancement $i : première image de la fenêtre ${t:-?} ms, première image de Stratéo ${d:-?} ms"
  [ -n "$t" ] && total+=("$t")
  [ -n "$d" ] && drawn+=("$d")
done
if [ "${#drawn[@]}" -eq 0 ]; then
  echo "::error::Aucun « Fully drawn » relevé : la mesure n'a pas abouti."
  exit 1
fi
mt=$(median "${total[@]}")
md=$(median "${drawn[@]}")
{
  echo "### Démarrage à froid ($runs lancements, médiane)"
  echo "- Première image de la fenêtre : $mt ms"
  echo "- Première image de Stratéo (Fully drawn) : $md ms (objectif < 3 000 ms)"
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
if [ "$md" -gt 3000 ]; then
  echo "::error::Démarrage de $md ms : l'objectif est de 3 s au plus."
  exit 1
fi

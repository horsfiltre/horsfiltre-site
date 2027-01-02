#!/usr/bin/env bash
# Compile pdfTeX en WebAssembly à partir des sources officielles de TeX Live 2026.
#   toile.sh <dossier de travail, contenant src/> <chaîne de compilation dépaquetée> <node> <dossier de construction/>
# Appelé par scripts/construire-moteur.mjs, qui a déjà vérifié l'empreinte de chaque source. Sortie : w/texk/web2c/pdftex.{js,wasm}.
#
# Deux passages. 1. Le compilateur de la machine fabrique les outils de TeX (tangle, web2c), qui traduisent pdftex.web en C : ce C ne
# dépend pas du compilateur. 2. Emscripten 3.1.6, épinglé, compile ce C : le résultat ne dépend donc que des sources épinglées.
set -euo pipefail
T=$1 CHAINE=$2 NODE=$3 ICI=$4
export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=1772409600
unset CFLAGS CXXFLAGS CPPFLAGS LDFLAGS CC CXX EM_CONFIG EM_CACHE EMCC_CFLAGS MAKEFLAGS
NATIF=$T/natif W=$T/w S=$T/src/texk/web2c X=$T/src/libs/xpdf/xpdf-src P=$T/src/libs/libpng/libpng-src
rm -rf "$NATIF" "$W" "$T/bin"; mkdir -p "$NATIF/texk/kpathsea" "$NATIF/texk/web2c" "$T/bin"
faire() { local j=$1; shift; "$@" > "$j" 2>&1 || { tail -n 40 "$j" >&2; exit 1; }; }

# --- 1. De pdftex.web au C.
cd "$NATIF/texk/kpathsea"; faire c.log ../../../src/texk/kpathsea/configure --disable-shared; faire m.log make -j2
cd "$NATIF/texk/web2c"
SANS=$(printf -- '--disable-%s ' synctex ptex eptex uptex euptex etex tex aleph luatex luajittex luahbtex xetex mf mp pmp upmp hitex web-progs shared native-texlive-build)
# shellcheck disable=SC2086
faire c.log ../../../src/texk/web2c/configure --disable-all-pkgs --enable-pdftex --enable-web2c $SANS --enable-texlive-build --without-x --without-system-zlib --without-system-libpng --without-system-kpathsea
faire m.log make pdftex0.c pdftexini.c pdftex-pool.c pdftexd.h pdftexcoerce.h

# --- 2. Du C au WebAssembly, avec la chaîne dépaquetée et elle seule.
export EM_CONFIG=$T/emscripten.cfg LD_LIBRARY_PATH=$CHAINE/usr/lib/llvm-15/lib:$CHAINE/usr/lib/x86_64-linux-gnu NODE_PATH=$CHAINE/usr/share/nodejs PYTHONDONTWRITEBYTECODE=1
cat > "$EM_CONFIG" <<FIN
EMSCRIPTEN_ROOT = '$CHAINE/usr/share/emscripten'
LLVM_ROOT = '$CHAINE/usr/bin'
BINARYEN_ROOT = '$CHAINE/usr'
NODE_JS = '$NODE'
CACHE = '$CHAINE/usr/share/emscripten/cache'
FROZEN_CACHE = True
LLVM_ADD_VERSION = '15'
CLANG_ADD_VERSION = '15'
FIN
for o in emcc em++ emar emranlib emconfigure emmake; do printf '#!/bin/sh\nexec python3 "%s/usr/share/emscripten/%s.py" "$@"\n' "$CHAINE" "$o" > "$T/bin/$o"; chmod +x "$T/bin/$o"; done
export PATH=$T/bin:$PATH
manque=$(ldd "$CHAINE/usr/lib/llvm-15/bin/clang" "$CHAINE/usr/lib/llvm-15/bin/lld" "$CHAINE/usr/bin/wasm-opt" | grep 'not found' || true)
[ -z "$manque" ] || { echo "Il manque à cette machine (Ubuntu 24.04 attendu) :" "$manque" >&2; exit 1; }

mkdir -p "$W"/{zlib,xpdf,libpng/include,texk/kpathsea,texk/web2c/obj,texk/web2c/w2c}
for l in zlib xpdf; do cd "$W/$l"; faire c.log emconfigure ../../src/libs/$l/configure --host=wasm32-unknown-emscripten --disable-shared CFLAGS=-O2 CXXFLAGS="-O2 -std=c++14"; faire m.log emmake make -j2; done
cd "$W/texk/kpathsea"; faire c.log emconfigure ../../../src/texk/kpathsea/configure --host=wasm32-unknown-emscripten --build=x86_64-pc-linux-gnu --disable-shared CFLAGS=-O2; faire m.log emmake make -j2 libkpathsea.la

# Les messages internes de pdfTeX citent le chemin de leur fichier source. On le remplace par celui de la toute première construction :
# le résultat ne dépend plus du dossier où l'on compile, et reste, octet pour octet, le moteur essayé en préproduction.
CHEMIN="-ffile-prefix-map=$T/src=/home/claude/wasm/src"
cd "$W/libpng"; cp "$P/png.h" "$P/pngconf.h" include/; cp "$P/scripts/pnglibconf.h.prebuilt" include/pnglibconf.h
for f in png pngerror pngget pngmem pngpread pngread pngrio pngrtran pngrutil pngset pngtrans pngwio pngwrite pngwtran pngwutil; do emcc -O2 -Iinclude -I"$W/zlib/include" "$CHEMIN" -c "$P/$f.c" -o $f.o; done
emar rcs libpng.a png*.o

cd "$W/texk/web2c"; cp "$NATIF"/texk/web2c/{pdftex0.c,pdftexini.c,pdftex-pool.c,pdftexd.h,pdftexcoerce.h} .
# WebAssembly est en 32 bits : seules deux tailles changent.
sed -E 's/^(#define SIZEOF_(LONG|VOID_P)) 8/\1 4/' "$NATIF/texk/web2c/w2c/c-auto.h" > w2c/c-auto.h
DRAPEAUX=(-DHAVE_CONFIG_H -I. "-I$S" -I./w2c "-I$W/texk" "-I$T/src/texk" "-I$W/zlib/include" "-I$W/libpng/include" -DPDF_PARSER_ONLY "-I$W/xpdf" "-I$W/xpdf/goo" "-I$W/xpdf/xpdf" "-I$X" "-I$X/goo" "-I$X/xpdf" "-I$X/fofi" "-I$S/libmd5" "-I$S/pdftexdir" "-I$S/synctexdir" -D__SyncTeX__ "$CHEMIN" -Wno-everything -Wno-error=implicit-function-declaration -O2)
compiler() { local f=$1 b; shift; b=$(basename "${f%.*}"); case $f in *.cc) em++ -std=c++14 "${DRAPEAUX[@]}" "$@" -c "$f" -o "obj/$b.o";; *) emcc "${DRAPEAUX[@]}" "$@" -c "$f" -o "obj/$b.o";; esac; }
for f in avl avlstuff mapfile pkin subfont tounicode utils vfpacket writeenc writefont writeimg writejbig2 writejpg writepng writet1 writet3 writettf writezip epdf; do compiler "$S/pdftexdir/$f.c"; done
compiler "$S/pdftexdir/pdftoepdf.cc"; compiler "$S/libmd5/md5.c"
for f in alloca basechsuffix chartostring coredump eofeoln fprintreal input2int openclose printversion setupvar uexit usage version zround; do compiler "$S/lib/$f.c"; done
for f in pdftexini pdftex0 pdftex-pool; do compiler $f.c; done
compiler "$S/pdftexdir/pdftexextra.c" -DpdfTeX -Dmain=pdftex_main
compiler "$S/synctexdir/synctex.c" '-DSYNCTEX_ENGINE_H="synctex-pdftex.h"'
# 128 Mo au départ, 640 au plus ; aucun eval ; un disque imaginaire, jamais celui de la machine.
em++ -O2 obj/*.o "$W/libpng/libpng.a" "$W/xpdf/libxpdf.a" "$W/texk/kpathsea/.libs/libkpathsea.a" "$W/zlib/libz.a" -o pdftex.js \
  -sMODULARIZE=1 -sEXPORT_NAME=creer -sENVIRONMENT=node --no-entry -sEXPORTED_FUNCTIONS=_pdftex_main,_malloc -sEXIT_RUNTIME=1 -sFORCE_FILESYSTEM=1 \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=134217728 -sMAXIMUM_MEMORY=671088640 -sTOTAL_STACK=8388608 -sDYNAMIC_EXECUTION=0 \
  -sEXPORTED_RUNTIME_METHODS=FS,ENV,stringToUTF8,setValue,lengthBytesUTF8 --js-library "$ICI/dehors.js"

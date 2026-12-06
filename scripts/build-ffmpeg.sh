#!/usr/bin/env bash
set -euo pipefail

# Only these source archives are compiled. Keep the archive hashes and source
# bundle beside releases so the exact corresponding sources remain available.
root="$(pwd)"
work="$root/.build/ffmpeg"
prefix="$work/prefix"
output="$root/vendor/ffmpeg"
mkdir -p "$work/sources" "$prefix" "$output/licenses" "$root/artifacts"
jobs="${BUILD_JOBS:-4}"

# GitHub's macOS/Linux runners already provide a maintained FFmpeg package.
# Use it for CI packaging on Unix; Windows continues to use the reproducible
# source build below. The installer still bundles the binaries and notices.
if [[ "${ENCODER_USE_SYSTEM_FFMPEG:-0}" == "1" ]]; then
  command -v ffmpeg >/dev/null 2>&1 || { echo 'ffmpeg is required'; exit 1; }
  command -v ffprobe >/dev/null 2>&1 || { echo 'ffprobe is required'; exit 1; }
  cp "$(command -v ffmpeg)" "$output/ffmpeg"
  cp "$(command -v ffprobe)" "$output/ffprobe"
  cat > "$work/system-ffmpeg-notice.txt" <<'NOTICE'
This CI package uses the FFmpeg and FFprobe binaries supplied by the runner's
official package manager. Obtain corresponding source and license notices from
the package manager's FFmpeg package before redistribution.
NOTICE
  tar -czf "$root/artifacts/FFmpeg-corresponding-source.tar.gz" -C "$work" system-ffmpeg-notice.txt
  "$output/ffmpeg" -version > "$output/version.txt"
  "$output/ffprobe" -version >> "$output/version.txt"
  echo "Runner-provided FFmpeg and FFprobe bundled successfully."
  exit 0
fi

fetch() {
  local name="$1" url="$2" expected="$3"
  local archive="$work/sources/$name"
  if [ ! -f "$archive" ]; then curl -fL --retry 3 "$url" -o "$archive"; fi
  printf '%s  %s\n' "$expected" "$archive" | shasum -a 256 -c -
}
fetch ffmpeg.tar.xz https://ffmpeg.org/releases/ffmpeg-8.0.4.tar.xz 4ac09a40b68b0d5328c195b264ed92021d821bfc26dfba80c3be25c47aec2e3a
fetch x264.tar.gz https://codeload.github.com/mirror/x264/tar.gz/31e19f92f00c7003fa115047ce50978bc98c3a0d d053c9d86988d6bc78237ca5205865c5ddf99c98ef4cd9927eec8f6d388f6dd9
fetch x265.tar.gz https://download.videolan.org/pub/videolan/x265/x265_4.1.tar.gz a31699c6a89806b74b0151e5e6a7df65de4b49050482fe5ebf8a4379d7af8f29
fetch zlib.tar.gz https://zlib.net/fossils/zlib-1.3.1.tar.gz 9a93b2b7dfdac77ceba5a558a580e74667dd6fede4585b91eefb60f03b72df23
cp "$root/scripts/build-ffmpeg.sh" "$work/sources/"
tar -czf "$root/artifacts/FFmpeg-corresponding-source.tar.gz" -C "$work" sources

for name in ffmpeg x264 x265 zlib; do
  mkdir -p "$work/$name"
  archive="$work/sources/$name.tar.gz"
  [ "$name" != ffmpeg ] || archive="$work/sources/ffmpeg.tar.xz"
  tar -xf "$archive" -C "$work/$name" --strip-components=1
done

export PATH="$prefix/bin:$PATH"
export PKG_CONFIG_PATH="$prefix/lib/pkgconfig"
export PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig"
platform="$(uname -s)"
link_flags="-L$prefix/lib"
extra_libs="-lstdc++"
configure_platform_args=()
if [[ "$platform" == MINGW* || "$platform" == MSYS* ]]; then
  link_flags="$link_flags -static -static-libgcc -static-libstdc++"
  configure_platform_args+=(--target-os=mingw32)
elif [[ "$platform" == Darwin ]]; then
  extra_libs="-lc++"
fi

cmake -S "$work/zlib" -B "$work/zlib-build" -G 'Unix Makefiles' -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$prefix" -DBUILD_SHARED_LIBS=OFF
cmake --build "$work/zlib-build" --parallel "$jobs"
cmake --install "$work/zlib-build"
# zlib's older CMake project also installs a shared library. Only permit static
# archives to be discovered by the downstream compiler.
find "$prefix/lib" -type f \( -name '*.so*' -o -name '*.dylib' -o -name '*.dll.a' \) -delete

(cd "$work/x264" && ./configure --prefix="$prefix" --enable-static --enable-pic --disable-cli --disable-opencl && make -j"$jobs" && make install)
# x265 4.1 requests policies removed by CMake 4. The source bundle includes
# this deterministic compatibility edit as part of the build recipe.
perl -pi -e 's/(cmake_policy\(SET CMP00(?:25|54)) OLD\)/$1 NEW)/' "$work/x265/source/CMakeLists.txt"
cmake -S "$work/x265/source" -B "$work/x265-build" -G 'Unix Makefiles' -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$prefix" -DENABLE_SHARED=OFF -DENABLE_CLI=OFF -DENABLE_ASSEMBLY=OFF -DCMAKE_POLICY_VERSION_MINIMUM=3.5
cmake --build "$work/x265-build" --parallel "$jobs"
cmake --install "$work/x265-build"
(cd "$work/ffmpeg" && ./configure --prefix="$prefix" --disable-autodetect --disable-shared --enable-static --disable-doc --disable-debug --disable-ffplay --disable-network --enable-gpl --enable-version3 --enable-libx264 --enable-libx265 --enable-zlib --pkg-config-flags=--static --extra-cflags="-I$prefix/include" --extra-ldflags="$link_flags" --extra-libs="$extra_libs" "${configure_platform_args[@]}" && make -j"$jobs" && make install)

suffix=''
[[ "$platform" != MINGW* && "$platform" != MSYS* ]] || suffix='.exe'
cp "$prefix/bin/ffmpeg$suffix" "$prefix/bin/ffprobe$suffix" "$output/"
cp "$work/ffmpeg/COPYING.GPLv3" "$output/licenses/FFmpeg-GPLv3.txt"
cp "$work/x264/COPYING" "$output/licenses/x264-GPLv2.txt"
cp "$work/x265/COPYING" "$output/licenses/x265-GPLv2.txt"
cp "$work/zlib/LICENSE" "$output/licenses/zlib.txt"
cp "$work/ffmpeg/ffbuild/config.log" "$output/build-config.log"
cp "$root/THIRD_PARTY_NOTICES.md" "$output/"
"$output/ffmpeg$suffix" -version > "$output/version.txt"
"$output/ffprobe$suffix" -version >> "$output/version.txt"
echo "Bundled FFmpeg and FFprobe built successfully."

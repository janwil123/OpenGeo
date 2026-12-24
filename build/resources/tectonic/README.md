# tkz-euclide toolchain staging area

The desktop packages ship the compilation toolchain as extra resources
(`electron-builder.yml`: `resources/tectonic` → `tectonic`). Stage it
here before `npm run dist:*` — the contents are gitignored, only this
README and the ignore rules are committed:

```sh
# Linux (from the repo root; scripts/get-tectonic.sh installs .tools/ first)
mkdir -p resources/tectonic
cp ../../.tools/tectonic resources/tectonic/tectonic
cp -r ../../.tools/bundle resources/tectonic/bundle

# Windows: download the platform archive from the tectonic releases
# (tectonic-x.y.z-x86_64-pc-windows-msvc.zip) and stage tectonic.exe
# plus the same bundle directory here.
```

CI (`.github/workflows`) should add the equivalent download step before
the `dist:linux` / `dist:win` jobs. The bundle is platform-independent —
one `.tools/bundle` serves every target; only the binary differs.
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path "chess-ext\engine" | Out-Null

function Install-Sf($ver, $fileBase) {
    $url = (npm view "stockfish@$ver" dist.tarball)
    $tmp = "_tmp_sf_$ver"
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    Invoke-WebRequest -Uri $url -OutFile "$tmp\sf.tgz"
    tar -xzf "$tmp\sf.tgz" -C $tmp "package/bin/$fileBase.js" "package/bin/$fileBase.wasm"
    Move-Item -Force "$tmp\package\bin\$fileBase.*" "chess-ext\engine\"
    Remove-Item -Recurse -Force $tmp
}

Install-Sf "18.0.8" "stockfish-18-single"
Install-Sf "19.0.1" "stockfish-19-single"
Write-Host "Stockfish 18 & 19 WASM installed into chess-ext\engine\"

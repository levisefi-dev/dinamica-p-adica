@echo off
setlocal
cd /d "%~dp0"

if not exist "C:\Users\USER\emsdk\emsdk_env.bat" (
    echo [ERROR] No se encontro Emscripten en C:\Users\USER\emsdk
    exit /b 1
)
call "C:\Users\USER\emsdk\emsdk_env.bat" >nul 2>&1

if not exist "..\webapp\wasm" mkdir "..\webapp\wasm"

echo [1/1] Compilando motor C++20 a WebAssembly (SINGLE_FILE)...
call em++ -std=c++20 -O3 -Wall -Wextra -Isrc src\wasm_bridge.cpp ^
    -sMODULARIZE=1 ^
    -sEXPORT_NAME=createQpWasm ^
    -sSINGLE_FILE=1 ^
    -sALLOW_MEMORY_GROWTH=1 ^
    -sINITIAL_MEMORY=33554432 ^
    -sMAXIMUM_MEMORY=536870912 ^
    -sENVIRONMENT=web,node ^
    -sEXPORTED_FUNCTIONS="['_malloc','_free']" ^
    -sEXPORTED_RUNTIME_METHODS="['ccall','cwrap','UTF8ToString','stringToUTF8','lengthBytesUTF8','HEAPF32','HEAPF64']" ^
    -o ..\webapp\wasm\qp_engine.js
if errorlevel 1 exit /b 1

echo OK: webapp\wasm\qp_engine.js generado correctamente.

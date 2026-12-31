@echo off
setlocal
cd /d "%~dp0"

if exist "C:\msys64\ucrt64\bin\g++.exe" (
    set "PATH=C:\msys64\ucrt64\bin;%PATH%"
    set "CXX=C:\msys64\ucrt64\bin\g++.exe"
) else (
    set "CXX=g++"
)

echo [1/2] Compilando test_engine.exe...
"%CXX%" -std=c++20 -O3 -march=native -Wall -Wextra -static src/test_engine.cpp -o test_engine.exe
if errorlevel 1 exit /b 1

echo [2/2] Compilando qp_lab.exe (OpenGL + Win32, 100%% estatico)...
"%CXX%" -std=c++20 -O3 -march=native -Wall -Wextra -static src/main.cpp -o qp_lab.exe -lopengl32 -lgdi32 -luser32 -lcomctl32 -mwindows
if errorlevel 1 exit /b 1

echo.
echo Compilacion exitosa: qp_lab.exe y test_engine.exe
endlocal

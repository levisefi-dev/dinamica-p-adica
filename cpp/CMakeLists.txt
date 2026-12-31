cmake_minimum_required(VERSION 3.16)
project(QpLabCpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)

add_executable(test_engine src/test_engine.cpp)
target_compile_options(test_engine PRIVATE -O3 -march=native -Wall -Wextra)
target_link_libraries(test_engine PRIVATE Threads::Threads)

if(WIN32)
    add_executable(qp_lab WIN32 src/main.cpp)
    target_compile_options(qp_lab PRIVATE -O3 -march=native -Wall -Wextra)
    target_link_libraries(qp_lab PRIVATE Threads::Threads opengl32 gdi32 user32 comctl32)
endif()

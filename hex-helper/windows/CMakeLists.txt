# SPDX-License-Identifier: AGPL-3.0-only
cmake_minimum_required(VERSION 3.18)
project(HexHelperAudio LANGUAGES CXX)
add_executable(hex-wasapi wasapi.cpp)
target_compile_features(hex-wasapi PRIVATE cxx_std_17)
target_compile_options(hex-wasapi PRIVATE /W4 /utf-8)
target_link_libraries(hex-wasapi PRIVATE ole32 uuid)
set_property(TARGET hex-wasapi PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

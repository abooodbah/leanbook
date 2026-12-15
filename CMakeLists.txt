cmake_minimum_required(VERSION 3.22)

file(READ "${CMAKE_CURRENT_SOURCE_DIR}/package.json" LEANBOOK_PACKAGE_JSON)
string(JSON LEANBOOK_MANIFEST_VERSION GET "${LEANBOOK_PACKAGE_JSON}" version)

project(
  LeanBook
  VERSION "${LEANBOOK_MANIFEST_VERSION}"
  DESCRIPTION "A small, fast, read-only EPUB reader"
  HOMEPAGE_URL "https://github.com/abooodbah/leanbook"
  LANGUAGES C CXX)

include(CTest)
include(GNUInstallDirs)

# The portable core and its tests.
add_subdirectory(src/core)
if(BUILD_TESTING)
  add_subdirectory(tests/core)
endif()

# The native hosts, the reader assets and their tests.
include(cmake/Hosts.cmake)

# What the Windows ZIP and the Linux packages hold.
include(cmake/Packaging.cmake)

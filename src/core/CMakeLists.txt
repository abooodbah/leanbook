# LeanBook's portable core, with miniz and pugixml compiled in. No Windows,
# Linux or interface code.

set(LEANBOOK_THIRD_PARTY "${PROJECT_SOURCE_DIR}/third_party")

option(LEANBOOK_WARNINGS_AS_ERRORS
  "Treat warnings in LeanBook's own core sources as errors" ON)

# Shared configuration for every target that includes miniz or pugixml, so
# the headers always see the same macros as the compiled sources.
add_library(leanbook_vendor_config INTERFACE)
target_include_directories(leanbook_vendor_config SYSTEM INTERFACE
  "${LEANBOOK_THIRD_PARTY}/miniz"
  "${LEANBOOK_THIRD_PARTY}/pugixml")
target_compile_definitions(leanbook_vendor_config INTERFACE
  MINIZ_NO_STDIO
  MINIZ_NO_TIME
  MINIZ_NO_ARCHIVE_WRITING_APIS
  MINIZ_NO_ZLIB_COMPATIBLE_NAMES
  PUGIXML_NO_EXCEPTIONS
  PUGIXML_NO_XPATH)

set(LEANBOOK_CORE_SOURCES
  Bookmarks.cpp
  ByteSource.cpp
  Css.cpp
  Entities.cpp
  Find.cpp
  Epub.cpp
  Library.cpp
  Links.cpp
  Paths.cpp
  Places.cpp
  Serve.cpp
  Sha1.cpp
  Xml.cpp
  Zip.cpp)
set(LEANBOOK_VENDOR_SOURCES
  "${LEANBOOK_THIRD_PARTY}/miniz/miniz.c"
  "${LEANBOOK_THIRD_PARTY}/pugixml/pugixml.cpp")

add_library(leanbook_core STATIC ${LEANBOOK_CORE_SOURCES} ${LEANBOOK_VENDOR_SOURCES})
target_compile_features(leanbook_core PUBLIC cxx_std_17)
target_include_directories(leanbook_core PUBLIC "${PROJECT_SOURCE_DIR}/src")
target_link_libraries(leanbook_core PUBLIC leanbook_vendor_config)

# Warnings apply to LeanBook's sources only; upstream code is compiled as is.
if(MSVC)
  set(LEANBOOK_CORE_WARNINGS /W4 /permissive- /utf-8)
  set(LEANBOOK_VENDOR_WARNINGS /w)
  set(LEANBOOK_WERROR /WX)
else()
  set(LEANBOOK_CORE_WARNINGS -Wall -Wextra -Wpedantic)
  set(LEANBOOK_VENDOR_WARNINGS -w)
  set(LEANBOOK_WERROR -Werror)
endif()
if(LEANBOOK_WARNINGS_AS_ERRORS)
  list(APPEND LEANBOOK_CORE_WARNINGS ${LEANBOOK_WERROR})
endif()
set_source_files_properties(${LEANBOOK_CORE_SOURCES}
  PROPERTIES COMPILE_OPTIONS "${LEANBOOK_CORE_WARNINGS}")
set_source_files_properties(${LEANBOOK_VENDOR_SOURCES}
  PROPERTIES COMPILE_OPTIONS "${LEANBOOK_VENDOR_WARNINGS}")

# Used by the tool, the tests and the hosts in sibling directories.
set(LEANBOOK_CORE_WARNINGS "${LEANBOOK_CORE_WARNINGS}" PARENT_SCOPE)

# leanbook-inspect: the report of one book as JSON, for tests and people.
add_executable(leanbook-inspect "${PROJECT_SOURCE_DIR}/tools/inspect/main.cpp")
target_compile_features(leanbook-inspect PRIVATE cxx_std_17)
target_compile_options(leanbook-inspect PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_link_libraries(leanbook-inspect PRIVATE leanbook_core)

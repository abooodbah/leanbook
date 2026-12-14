# LeanBook's portable core: no Windows, Linux or interface code.

option(LEANBOOK_WARNINGS_AS_ERRORS
  "Treat warnings in LeanBook's own core sources as errors" ON)

set(LEANBOOK_CORE_SOURCES
  Links.cpp)

add_library(leanbook_core STATIC ${LEANBOOK_CORE_SOURCES})
target_compile_features(leanbook_core PUBLIC cxx_std_17)
target_include_directories(leanbook_core PUBLIC "${PROJECT_SOURCE_DIR}/src")

if(MSVC)
  set(LEANBOOK_CORE_WARNINGS /W4 /permissive- /utf-8)
  set(LEANBOOK_WERROR /WX)
else()
  set(LEANBOOK_CORE_WARNINGS -Wall -Wextra -Wpedantic)
  set(LEANBOOK_WERROR -Werror)
endif()
if(LEANBOOK_WARNINGS_AS_ERRORS)
  list(APPEND LEANBOOK_CORE_WARNINGS ${LEANBOOK_WERROR})
endif()
target_compile_options(leanbook_core PRIVATE ${LEANBOOK_CORE_WARNINGS})

# Used by the tests and the hosts in sibling directories.
set(LEANBOOK_CORE_WARNINGS "${LEANBOOK_CORE_WARNINGS}" PARENT_SCOPE)

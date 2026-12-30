# The core's tests: built-in books in CoreTests.cpp, bookmarks in
# BookmarkTests.cpp, what the reader receives
# in ServeTests.cpp, books written by tests/fixtures/make_books.py, and an
# optional libFuzzer harness.

add_executable(leanbook_core_tests CoreTests.cpp TestZip.cpp)
target_compile_features(leanbook_core_tests PRIVATE cxx_std_17)
target_compile_options(leanbook_core_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_link_libraries(leanbook_core_tests PRIVATE leanbook_core leanbook_vendor_config)
add_test(NAME leanbook-core COMMAND leanbook_core_tests)

add_executable(leanbook_bookmark_tests BookmarkTests.cpp TestZip.cpp)
target_compile_features(leanbook_bookmark_tests PRIVATE cxx_std_17)
target_compile_options(leanbook_bookmark_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_link_libraries(leanbook_bookmark_tests PRIVATE leanbook_core leanbook_vendor_config)
add_test(NAME leanbook-bookmarks COMMAND leanbook_bookmark_tests)

add_executable(leanbook_serve_tests ServeTests.cpp TestZip.cpp)
target_compile_features(leanbook_serve_tests PRIVATE cxx_std_17)
target_compile_options(leanbook_serve_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_link_libraries(leanbook_serve_tests PRIVATE leanbook_core leanbook_vendor_config)
add_test(NAME leanbook-serve COMMAND leanbook_serve_tests)

add_executable(leanbook_find_tests FindTests.cpp TestZip.cpp)
target_compile_features(leanbook_find_tests PRIVATE cxx_std_17)
target_compile_options(leanbook_find_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_compile_definitions(leanbook_find_tests PRIVATE
  LEANBOOK_FIND_CASES="${PROJECT_SOURCE_DIR}/tests/fixtures/find-cases.txt")
target_link_libraries(leanbook_find_tests PRIVATE leanbook_core leanbook_vendor_config)
add_test(NAME leanbook-find COMMAND leanbook_find_tests)

# Books written by tests/fixtures/make_books.py with Python's zipfile, opened
# through leanbook-inspect.
find_package(Python3 COMPONENTS Interpreter)
if(Python3_Interpreter_FOUND)
  add_test(NAME leanbook-core-books
    COMMAND Python3::Interpreter ${PROJECT_SOURCE_DIR}/tests/fixtures/check_books.py
            $<TARGET_FILE:leanbook-inspect> ${CMAKE_CURRENT_BINARY_DIR}/books)
  add_test(NAME leanbook-find-books
    COMMAND leanbook_find_tests ${CMAKE_CURRENT_BINARY_DIR}/books)
  set_tests_properties(leanbook-core-books PROPERTIES FIXTURES_SETUP leanbook-books)
  set_tests_properties(leanbook-find-books PROPERTIES FIXTURES_REQUIRED leanbook-books)
endif()

# A libFuzzer harness for OpenBook and ReadPart. Clang only.
option(LEANBOOK_ENABLE_FUZZ "Build the libFuzzer harness (Clang only)" OFF)
if(LEANBOOK_ENABLE_FUZZ)
  if(NOT CMAKE_CXX_COMPILER_ID MATCHES "Clang")
    message(FATAL_ERROR "LEANBOOK_ENABLE_FUZZ needs Clang")
  endif()
  # Coverage feedback needs the core itself instrumented, not only the harness.
  target_compile_options(leanbook_core PRIVATE -fsanitize=fuzzer-no-link,address,undefined)
  target_link_options(leanbook_core INTERFACE -fsanitize=address,undefined)
  add_executable(leanbook_fuzz_open FuzzOpen.cpp TestZip.cpp)
  target_compile_features(leanbook_fuzz_open PRIVATE cxx_std_17)
  target_compile_options(leanbook_fuzz_open PRIVATE -fsanitize=fuzzer,address,undefined)
  target_link_options(leanbook_fuzz_open PRIVATE -fsanitize=fuzzer,address,undefined)
  target_link_libraries(leanbook_fuzz_open PRIVATE leanbook_core leanbook_vendor_config)
endif()

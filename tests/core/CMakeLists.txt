# The core's tests: built-in books in CoreTests.cpp.

add_executable(leanbook_core_tests CoreTests.cpp TestZip.cpp)
target_compile_features(leanbook_core_tests PRIVATE cxx_std_17)
target_compile_options(leanbook_core_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
target_link_libraries(leanbook_core_tests PRIVATE leanbook_core leanbook_vendor_config)
add_test(NAME leanbook-core COMMAND leanbook_core_tests)

# What a package holds (docs/SPEC.md section 12): the install layout of each
# system, and the Debian package CPack makes on Linux. The release scripts
# in scripts/ turn an installed tree into the files of a release.

if(WIN32 AND TARGET LeanBook)
  # The folder layout of the Windows ZIP: LeanBook.exe with its loader DLL
  # and the reader assets beside it, the inspection tool in tools\, and the
  # notices. scripts/package-release.ps1 adds the installer.
  install(TARGETS LeanBook RUNTIME DESTINATION ".")
  install(FILES "${LEANBOOK_WEBVIEW2_NATIVE}/WebView2Loader.dll" DESTINATION ".")
  install(DIRECTORY "${LEANBOOK_RUNTIME_ASSETS}/" DESTINATION "assets")
  install(TARGETS leanbook-inspect RUNTIME DESTINATION "tools")
  install(FILES "${LEANBOOK_ROOT}/README.md" "${LEANBOOK_ROOT}/LICENSE" "${LEANBOOK_NOTICES_FILE}"
    DESTINATION ".")
endif()

if(CMAKE_SYSTEM_NAME STREQUAL "Linux" AND TARGET leanbook)
  set(LEANBOOK_APP_ID "io.github.abooodbah.leanbook")
  configure_file(
    "${LEANBOOK_ROOT}/packaging/linux/${LEANBOOK_APP_ID}.metainfo.xml.in"
    "${CMAKE_BINARY_DIR}/${LEANBOOK_APP_ID}.metainfo.xml"
    @ONLY)
  # The desktop file names application/epub+zip, so a file manager offers
  # LeanBook for .epub files.
  install(FILES "${LEANBOOK_ROOT}/packaging/linux/${LEANBOOK_APP_ID}.desktop"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/applications")
  install(FILES "${CMAKE_BINARY_DIR}/${LEANBOOK_APP_ID}.metainfo.xml"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/metainfo")
  install(FILES "${LEANBOOK_ROOT}/brand/leanbook-icon-256.png"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/icons/hicolor/256x256/apps"
    RENAME "${LEANBOOK_APP_ID}.png")
  install(FILES "${LEANBOOK_ROOT}/brand/leanbook-icon-512.png"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/icons/hicolor/512x512/apps"
    RENAME "${LEANBOOK_APP_ID}.png")
  install(FILES "${LEANBOOK_ROOT}/brand/leanbook-mark.svg"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps"
    RENAME "${LEANBOOK_APP_ID}.svg")
  install(FILES "${LEANBOOK_ROOT}/README.md" DESTINATION "${CMAKE_INSTALL_DOCDIR}")

  if(CMAKE_SYSTEM_PROCESSOR MATCHES "^(x86_64|amd64|AMD64)$")
    set(LEANBOOK_RELEASE_ARCHITECTURE "x86_64")
    set(CPACK_DEBIAN_PACKAGE_ARCHITECTURE "amd64")
  else()
    set(LEANBOOK_RELEASE_ARCHITECTURE "${CMAKE_SYSTEM_PROCESSOR}")
  endif()

  set(CPACK_GENERATOR "DEB")
  set(CPACK_PACKAGE_NAME "LeanBook")
  set(CPACK_PACKAGE_VENDOR "Abdulfatah Bahbouh")
  set(CPACK_PACKAGE_CONTACT "https://github.com/abooodbah/leanbook/issues")
  set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "${PROJECT_DESCRIPTION}")
  set(CPACK_PACKAGE_HOMEPAGE_URL "${PROJECT_HOMEPAGE_URL}")
  set(CPACK_PACKAGE_VERSION "${PROJECT_VERSION}")
  set(CPACK_PACKAGE_FILE_NAME "LeanBook-v${PROJECT_VERSION}-linux-${LEANBOOK_RELEASE_ARCHITECTURE}")
  set(CPACK_RESOURCE_FILE_LICENSE "${LEANBOOK_ROOT}/LICENSE")
  set(CPACK_STRIP_FILES TRUE)
  set(CPACK_DEBIAN_PACKAGE_MAINTAINER "Abdulfatah Bahbouh")
  set(CPACK_DEBIAN_PACKAGE_NAME "leanbook")
  set(CPACK_DEBIAN_PACKAGE_SECTION "text")
  set(CPACK_DEBIAN_PACKAGE_PRIORITY "optional")
  set(CPACK_DEBIAN_PACKAGE_HOMEPAGE "${PROJECT_HOMEPAGE_URL}")
  # dpkg-shlibdeps finds the GTK 4 and WebKitGTK 6.0 packages the binary
  # and the request guard link.
  set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS ON)
  set(CPACK_DEBIAN_FILE_NAME "${CPACK_PACKAGE_FILE_NAME}.deb")
  set(CPACK_INCLUDE_TOPLEVEL_DIRECTORY TRUE)
  include(CPack)
endif()

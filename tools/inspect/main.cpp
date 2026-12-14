// leanbook-inspect: prints the core's report of one book as JSON. With
// --part PATH it writes that part's bytes as stored (fonts restored), and with
// --serve PATH it writes the part as the reader receives it, after the core's
// allow list, with the status and type on standard error. Exit status 0 when
// the book opened and the part was found, 1 when not, 2 for a usage error.

#include <cstdio>
#include <iostream>
#include <string>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "core/Epub.h"
#include "core/Serve.h"

int main(int argc, char** argv) {
    std::string book;
    std::string part;
    std::string serve;
    for (int index = 1; index < argc; ++index) {
        const std::string argument = argv[index];
        if (argument == "--part" && index + 1 < argc) {
            part = argv[++index];
        } else if (argument == "--serve" && index + 1 < argc) {
            serve = argv[++index];
        } else if (book.empty()) {
            book = argument;
        } else {
            book.clear();
            break;
        }
    }
    if (book.empty()) {
        std::cerr << "Usage: leanbook-inspect BOOK.epub [--part ARCHIVE-PATH | --serve ARCHIVE-PATH]\n";
        return 2;
    }
    const leanbook::core::OpenResult result = leanbook::core::OpenBookFile(book);
    if (!serve.empty()) {
        if (!result.ok) {
            std::cerr << result.errorMessage << '\n';
            return 1;
        }
        const leanbook::core::ServedPart served =
            leanbook::core::ServePart(*result.book, serve, "/book/1/1/");
        std::cerr << served.status << ' ' << served.contentType << '\n';
#ifdef _WIN32
        _setmode(_fileno(stdout), _O_BINARY);
#endif
        std::fwrite(served.body.data(), 1, served.body.size(), stdout);
        return served.status == 200 ? 0 : 1;
    }
    if (part.empty()) {
        std::cout << leanbook::core::ReportToJson(result) << '\n';
        return result.ok ? 0 : 1;
    }
    if (!result.ok) {
        std::cerr << result.errorMessage << '\n';
        return 1;
    }
    const leanbook::core::PartResult read = result.book->ReadPart(part);
    if (!read.ok) {
        std::cerr << read.errorMessage << '\n';
        return 1;
    }
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    std::fwrite(read.bytes.data(), 1, read.bytes.size(), stdout);
    return 0;
}

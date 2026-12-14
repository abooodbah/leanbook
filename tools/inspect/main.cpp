// leanbook-inspect: prints the core's report of one book as JSON, and with
// --part PATH, writes that part's bytes (as the reader would receive them)
// to standard output. Exit status 0 when the book opened, 1 when it did not,
// 2 for a usage error.

#include <cstdio>
#include <iostream>
#include <string>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "core/Epub.h"

int main(int argc, char** argv) {
    std::string book;
    std::string part;
    for (int index = 1; index < argc; ++index) {
        const std::string argument = argv[index];
        if (argument == "--part" && index + 1 < argc) {
            part = argv[++index];
        } else if (book.empty()) {
            book = argument;
        } else {
            book.clear();
            break;
        }
    }
    if (book.empty()) {
        std::cerr << "Usage: leanbook-inspect BOOK.epub [--part ARCHIVE-PATH]\n";
        return 2;
    }
    const leanbook::core::OpenResult result = leanbook::core::OpenBookFile(book);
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

# LeanBook Microsoft Store listing

Paste each field into Partner Center > LeanBook > Submission > Store listings, one block per language: English (United States), Japanese (Japan) and Chinese (Simplified, China). These are the three languages of LeanBook's interface.

On 2026-12-16 the Japanese and Chinese short descriptions, descriptions, features, search terms, what's new and captions were translated back to English with Google Translate, and each read back with the English meaning.

## Product

- Product name (reserved 2026-12-16): LeanBook. The MSIX manifest DisplayName is set to it, and the executable and window title use the same name. It is the same in every language.
- Store ID: 9NZZJ07BGFM6. Package family name: LeanAppsStudio.LeanBook_q7qj5gk1302xr.
- Publisher display name: Lean Apps Studio
- Version in this pack: 0.3.0 (package version 0.3.0.0)
- File type it opens: EPUB books (.epub) without DRM
- The name, short title and search terms must not contain another vendor's product name. None of the values below do.

## Category

- Category: Books & reference
- Subcategory: E-reader (if Partner Center offers subcategories for this category)

## Links

- Website: leave empty. LeanBook has no site of its own yet.
- Support contact: https://github.com/abooodbah/leanbook/issues
- Privacy policy: https://github.com/abooodbah/leanbook#privacy-policy

## Additional information

- Pricing: Free. No in-app purchases, no ads, no subscriptions.
- Personal information: the app does not access, collect, or transmit personal information.
- System requirements: Windows 10 version 1809 or later, or Windows 11, x64. Needs the Microsoft Edge WebView2 Runtime, which is part of Windows 11 and is installed on supported Windows 10 PCs by Windows Update.

## Screenshots

Three Desktop screenshots, 1920x1080, in `store/screenshots/`. They are captures of the released 0.1.0 app showing a short story written for them, made by:

```powershell
python store/screenshots/make-sample-book.py $env:TEMP\harbour-light.epub
node store/screenshots/capture-store.mjs path\to\LeanBook.exe $env:TEMP\harbour-light.epub
```

Upload the same three files in every language, with that language's caption.

| File | en-US | ja-JP | zh-CN |
| --- | --- | --- | --- |
| `01-reading.png` | The contents beside the chapter you are reading. | 読んでいる章の横に目次が表示されます。 | 正在阅读的章节旁边显示目录。 |
| `02-pages.png` | The paged view with two columns and larger text. | 大きな文字の 2 段組みのページ表示。 | 两栏分页视图，文字放大。 |
| `03-find.png` | Find a word in every chapter of the book. | 本のすべての章から言葉を検索します。 | 在全书所有章节中查找词语。 |

## Chinese (Traditional), zh-Hant

The text is in `store/listing-text.json`. The "Store page text" workflow puts it on the Store page. `store/whats-new.json` needs a `zh-hant` text from the first release after that listing goes live, or the release stops.

## English (United States), en-US

### Short title (50 characters or fewer)

LeanBook

### Short description

Read EPUB books offline. Nothing in a book runs, and nothing it links to is fetched.

### Description

LeanBook is a small EPUB reader for Windows. It opens a book, shows one chapter at a time, and remembers where you stopped.

It opens EPUB 2 and EPUB 3 books without DRM. The contents sit beside the chapter. Read in a scrolling view, or in a paged view with one or two columns. After you follow a link or a footnote, Back returns you to where you were. Open several books as tabs in one window.

LeanBook keeps your place in each book on your computer, even when the file is moved or renamed. Choose the text size, line spacing, page width, and the book's own fonts or the reader's, and pick one of five themes. Find searches every chapter of the book.

Books in right-to-left languages such as Arabic and Hebrew, and vertical Japanese text, run in the direction the book asks for.

Every book is treated as untrusted. Scripts in a book never run, and nothing a book points to is fetched from the internet. A web link opens in your browser only when you click it. The book file is never changed.

The interface is in English, Simplified Chinese, and Japanese. Every control works from the keyboard and has a name for screen readers. No account, no ads, and no telemetry.

LeanBook draws pages with the Microsoft Edge WebView2 Runtime that Windows provides. It is free and open source under the MIT License.

### Product features

- Opens EPUB 2 and EPUB 3 books without DRM
- Contents beside the chapter
- Scrolling view, or a paged view with one or two columns
- Back after a link or a footnote
- Several books open as tabs in one window
- Remembers your place in each book, even when the file is moved
- Text size, line spacing, page width and font
- Five themes
- Find across every chapter of the book
- Right-to-left books and vertical Japanese text
- Scripts in a book never run
- Nothing a book points to is fetched
- Interface in English, Simplified Chinese, and Japanese
- Keyboard use throughout and names for screen readers
- No account, no ads, no telemetry
- Free and open source (MIT License)

### Search terms (7)

- epub reader
- epub viewer
- ebook reader
- read epub
- ebook viewer
- book reader
- open epub

### What's new in this version

You can now bookmark places in a book and go back to them. Press Ctrl+D or use the bookmark button. Find is faster.

### Copyright and trademark info

Copyright (c) 2026 Abdulfatah Bahbouh. Released under the MIT License.

## Japanese (Japan), ja-JP

### Short title (50 characters or fewer)

LeanBook

### Short description

EPUB の本をオフラインで読めます。本の中のスクリプトは実行されず、リンク先も取得しません。

### Description

LeanBook は、Windows 用の小さな EPUB リーダーです。本を開き、章を 1 つずつ表示し、読んだ場所を覚えています。

DRM のない EPUB 2 と EPUB 3 の本を開きます。章の横に目次が表示されます。スクロール表示のほか、1 段または 2 段のページ表示でも読めます。リンクや脚注をたどったあとは、[戻る] で元の場所に戻れます。複数の本を 1 つのウィンドウのタブで開けます。

LeanBook は、本ごとに読んだ場所をコンピューターに保存します。ファイルを移動したり名前を変えたりしても失われません。文字の大きさ、行間、ページの幅、本のフォントかリーダーのフォントかを選べます。テーマは 5 種類です。検索では本のすべての章を探します。

アラビア語やヘブライ語など右から左に書く言語の本や、縦書きの日本語は、本が指定する向きで表示されます。

すべての本を信頼できないものとして扱います。本の中のスクリプトは実行されず、本が参照するものをインターネットから取得することもありません。Web のリンクは、クリックしたときだけブラウザーで開きます。本のファイルが変更されることはありません。

表示言語は英語、簡体字中国語、日本語です。すべての操作をキーボードで行え、各操作にはスクリーン リーダー用の名前があります。アカウント、広告、テレメトリはありません。

LeanBook は、Windows に含まれる Microsoft Edge WebView2 ランタイムでページを描画します。MIT ライセンスの無料のオープンソース ソフトウェアです。

### Product features

- DRM のない EPUB 2 と EPUB 3 の本を開く
- 章の横に目次
- スクロール表示、または 1 段か 2 段のページ表示
- リンクや脚注のあとに [戻る] で元の場所へ
- 複数の本を 1 つのウィンドウのタブで開く
- 本ごとに読んだ場所を保存 (ファイルを移動しても失われない)
- 文字の大きさ、行間、ページの幅、フォント
- 5 種類のテーマ
- 本のすべての章を検索
- 右から左に書く本と縦書きの日本語
- 本の中のスクリプトは実行されない
- 本が参照するものは取得しない
- 英語、簡体字中国語、日本語の表示
- すべてキーボードで操作でき、スクリーン リーダー用の名前付き
- アカウント、広告、テレメトリなし
- 無料のオープンソース (MIT ライセンス)

### Search terms (7)

- epub リーダー
- epub ビューアー
- 電子書籍リーダー
- epub を読む
- 電子書籍ビューアー
- 読書アプリ
- epub を開く

### What's new in this version

本の中の場所にしおりを付けて、あとで戻れるようになりました。Ctrl+D を押すか、しおりのボタンを使います。検索が速くなりました。

### Copyright and trademark info

Copyright (c) 2026 Abdulfatah Bahbouh. Released under the MIT License.

## Chinese (Simplified, China), zh-CN (zh-Hans)

### Short title (50 characters or fewer)

LeanBook

### Short description

离线阅读 EPUB 图书。书中的脚本不会运行，也不会获取书中链接的内容。

### Description

LeanBook 是一款小巧的 Windows EPUB 阅读器。它打开一本书，一次显示一章，并记住你读到的位置。

它可以打开没有 DRM 的 EPUB 2 和 EPUB 3 图书。目录显示在章节旁边。可以用滚动视图阅读，也可以用一栏或两栏的分页视图阅读。点击链接或脚注后，按“返回”即可回到原来的位置。可以在一个窗口中以标签页打开多本书。

LeanBook 在你的电脑上保存每本书的阅读位置，即使文件被移动或重命名也不会丢失。可以选择文字大小、行距、页面宽度，以及使用书本自带的字体还是阅读器的字体，并提供五种主题。查找功能会搜索书中的所有章节。

阿拉伯语、希伯来语等从右到左书写的图书，以及竖排的日语文字，都会按照书本指定的方向显示。

每本书都被视为不受信任的内容。书中的脚本不会运行，也不会从互联网获取书中引用的任何内容。网页链接只有在你点击时才会在浏览器中打开。图书文件永远不会被修改。

界面语言为英语、简体中文和日语。所有操作都可以用键盘完成，每个控件都有供屏幕阅读器使用的名称。无需帐户，没有广告，没有遥测。

LeanBook 使用 Windows 提供的 Microsoft Edge WebView2 运行时绘制页面。它是免费的开源软件，采用 MIT 许可证。

### Product features

- 打开没有 DRM 的 EPUB 2 和 EPUB 3 图书
- 目录显示在章节旁边
- 滚动视图，或一栏、两栏的分页视图
- 点击链接或脚注后可“返回”原处
- 在一个窗口中以标签页打开多本书
- 记住每本书的阅读位置，移动文件后也不会丢失
- 文字大小、行距、页面宽度和字体
- 五种主题
- 在全书所有章节中查找
- 从右到左书写的图书和竖排日语
- 书中的脚本不会运行
- 不获取书中引用的任何内容
- 界面语言为英语、简体中文和日语
- 全部可用键盘操作，控件有屏幕阅读器名称
- 无需帐户，没有广告，没有遥测
- 免费开源 (MIT 许可证)

### Search terms (7)

- epub 阅读器
- epub 查看器
- 电子书阅读器
- 阅读 epub
- 电子书查看器
- 读书软件
- 打开 epub

### What's new in this version

现在可以在书中添加书签，之后回到该位置。按 Ctrl+D 或使用书签按钮。查找速度更快。

### Copyright and trademark info

Copyright (c) 2026 Abdulfatah Bahbouh. Released under the MIT License.

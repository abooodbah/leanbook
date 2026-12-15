@{
    # Read by New-StorePackage.ps1, New-StoreImages.ps1 and Test-StorePackage.ps1.
    AppId = 'LeanBook'
    # The product name the manifest's DisplayName gives the Store listing. It
    # must equal the name reserved in Partner Center, which is not reserved.
    StoreDisplayName = 'LeanBook EPUB Reader'
    Executable = 'LeanBook.exe'
    # The command alias; the ZIP installer registers the same name under App Paths.
    Alias = 'leanbook.exe'
    IconSvg = 'brand\leanbook-mark.svg'
    # The extensions installer\install.ps1 registers.
    Extensions = @('.epub')
    RequiredFiles = @(
        'WebView2Loader.dll',
        'assets\reader.html',
        'assets\reader.css',
        'assets\reader.js',
        'assets\text.js',
        'assets\find.js',
        'tools\leanbook-inspect.exe'
    )
    # ZIP-only files. In the MSIX, Windows installs, associates and uninstalls.
    ExcludeFromPackage = @('installer', 'INSTALL.txt')
    ReleaseAssetPattern = 'LeanBook-v{0}-windows-x64.zip'
    # Used until the repository variables hold the Partner Center values.
    PlaceholderIdentityName = 'Placeholder.LeanBook'
    PlaceholderPublisher = 'CN=PLACEHOLDER-SET-MSIX_PUBLISHER'
    DefaultPublisherDisplayName = 'Lean Apps Studio'
}

module.exports = {
  toolsets: { nsis: '1.2.1' },
  appId: 'io.github.aethelgard.Crawler',
  productName: 'Aethelgard Crawler',
  directories: { output: 'release' },
  electronVersion: '45.8.2',
  electronLanguages: ['en-US'],
  npmRebuild: false,
  // Only original art and game files. Never distribute the local Classic pack.
  files: [
    'windows/main.cjs', 'index.html', 'src/**/*.{js,css}', 'data/*.json',
    'assets/art/**/*', 'assets/fonts/*', 'assets/generated/**/*',
  ],
  win: {
    icon: 'windows/helmet.ico',
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'Aethelgard-Crawler-Setup-${version}-x64.${ext}',
  },
  nsis: {
    script: 'windows/setup.nsi',
    oneClick: false,
    packElevateHelper: false,
    installerLanguages: ['en_US'],
    installerSidebar: 'windows/wizard.bmp',
    installerIcon: 'windows/helmet.ico',
    uninstallerIcon: 'windows/helmet.ico',
    deleteAppDataOnUninstall: false,
  },
};
